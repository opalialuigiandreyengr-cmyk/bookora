/**
 * Automatically detects the QR code inside a screenshot (GCash, Maya, QRPh, Bank)
 * using QR finder-pattern (1:1:3:1:1) detection and crops tightly around the QR
 * with a clean white quiet zone. Falls back to the original image if not detected.
 */

type FinderHit = { cx: number; cy: number; size: number };

function isFinderRatio(r0: number, r1: number, r2: number, r3: number, r4: number): boolean {
  const total = r0 + r1 + r2 + r3 + r4
  if (total < 14) return false
  const unit = total / 7
  const tol = unit * 0.58
  return (
    Math.abs(r0 - unit) <= tol &&
    Math.abs(r1 - unit) <= tol &&
    Math.abs(r2 - 3 * unit) <= tol * 1.4 &&
    Math.abs(r3 - unit) <= tol &&
    Math.abs(r4 - unit) <= tol
  )
}

function checkVerticalFinder(
  binary: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  estSize: number
): boolean {
  const x = Math.round(cx)
  if (x < 0 || x >= width) return false
  const startY = Math.round(cy)
  if (startY < 0 || startY >= height || binary[startY * width + x] !== 1) return false

  let y = startY
  while (y >= 0 && binary[y * width + x] === 1) y -= 1
  const cTop = y + 1
  let r1 = 0
  while (y >= 0 && binary[y * width + x] === 0) { r1 += 1; y -= 1 }
  let r0 = 0
  while (y >= 0 && binary[y * width + x] === 1) { r0 += 1; y -= 1 }

  y = startY
  while (y < height && binary[y * width + x] === 1) y += 1
  const cBot = y - 1
  const r2 = cBot - cTop + 1
  let r3 = 0
  while (y < height && binary[y * width + x] === 0) { r3 += 1; y += 1 }
  let r4 = 0
  while (y < height && binary[y * width + x] === 1) { r4 += 1; y += 1 }

  const vTotal = r0 + r1 + r2 + r3 + r4
  if (Math.abs(vTotal - estSize) > estSize * 0.55) return false
  return isFinderRatio(r0, r1, r2, r3, r4)
}

function detectQrBounds(
  gray: Uint8Array,
  width: number,
  height: number,
  threshold: number
): { x: number; y: number; w: number; h: number } | null {
  const binary = new Uint8Array(width * height)
  for (let i = 0; i < gray.length; i += 1) {
    binary[i] = gray[i] < threshold ? 1 : 0
  }

  const hits: FinderHit[] = []
  const rowStep = height > 450 ? 2 : 1

  for (let y = 2; y < height - 2; y += rowStep) {
    const rowOff = y * width
    const runs: number[] = []
    const colors: number[] = []
    let curColor = binary[rowOff]
    let curLen = 1
    for (let x = 1; x < width; x += 1) {
      const c = binary[rowOff + x]
      if (c === curColor) {
        curLen += 1
      } else {
        runs.push(curLen)
        colors.push(curColor)
        curColor = c
        curLen = 1
      }
    }
    runs.push(curLen)
    colors.push(curColor)

    let pos = 0
    for (let i = 0; i < runs.length - 4; i += 1) {
      if (
        colors[i] === 1 &&
        isFinderRatio(runs[i], runs[i + 1], runs[i + 2], runs[i + 3], runs[i + 4])
      ) {
        const total = runs[i] + runs[i + 1] + runs[i + 2] + runs[i + 3] + runs[i + 4]
        const cx = pos + runs[i] + runs[i + 1] + runs[i + 2] / 2
        if (checkVerticalFinder(binary, width, height, cx, y, total)) {
          hits.push({ cx, cy: y, size: total })
        }
      }
      pos += runs[i]
    }
  }

  if (hits.length < 3) return null

  // Cluster nearby hits into distinct finder squares
  const clusters: { sumX: number; sumY: number; sumSize: number; count: number }[] = []
  for (const h of hits) {
    let merged = false
    for (const cl of clusters) {
      const mx = cl.sumX / cl.count
      const my = cl.sumY / cl.count
      const ms = cl.sumSize / cl.count
      if (Math.hypot(h.cx - mx, h.cy - my) < Math.max(ms * 0.7, 14)) {
        cl.sumX += h.cx
        cl.sumY += h.cy
        cl.sumSize += h.size
        cl.count += 1
        merged = true
        break
      }
    }
    if (!merged) {
      clusters.push({ sumX: h.cx, sumY: h.cy, sumSize: h.size, count: 1 })
    }
  }

  const strong = clusters
    .filter((c) => c.count >= 2)
    .map((c) => ({
      cx: c.sumX / c.count,
      cy: c.sumY / c.count,
      size: c.sumSize / c.count,
      count: c.count,
    }))
    .sort((a, b) => b.count - a.count)

  if (strong.length < 3) return null

  // Pick the top 3 clusters with consistent finder size
  const top = strong.slice(0, 6)
  const medianSize = top[0].size
  const consistent = top
    .filter((c) => Math.abs(c.size - medianSize) <= medianSize * 0.45)
    .slice(0, 3)

  if (consistent.length < 3) return null

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const c of consistent) {
    const half = c.size / 2
    minX = Math.min(minX, c.cx - half)
    minY = Math.min(minY, c.cy - half)
    maxX = Math.max(maxX, c.cx + half)
    maxY = Math.max(maxY, c.cy + half)
  }

  const rawW = maxX - minX
  const rawH = maxY - minY
  const side = Math.max(rawW, rawH)
  if (side < 40) return null

  // Add clean 6% quiet zone around the QR code
  const pad = side * 0.06
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const finalSide = side + pad * 2

  return {
    x: Math.max(0, cx - finalSide / 2),
    y: Math.max(0, cy - finalSide / 2),
    w: Math.min(width, finalSide),
    h: Math.min(height, finalSide),
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("Could not decode image."))
    img.src = src
  })
}

export async function autoCropQrBlob(sourceBlob: Blob): Promise<Blob> {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return sourceBlob
  }
  const objectUrl = URL.createObjectURL(sourceBlob)
  try {
    const img = await loadHtmlImage(objectUrl)
    const natW = img.naturalWidth || img.width
    const natH = img.naturalHeight || img.height
    if (!natW || !natH) return sourceBlob

    const maxScan = 760
    const scale = Math.min(1, maxScan / Math.max(natW, natH))
    const scanW = Math.max(1, Math.round(natW * scale))
    const scanH = Math.max(1, Math.round(natH * scale))

    const scanCanvas = document.createElement("canvas")
    scanCanvas.width = scanW
    scanCanvas.height = scanH
    const scanCtx = scanCanvas.getContext("2d")
    if (!scanCtx) return sourceBlob
    scanCtx.drawImage(img, 0, 0, scanW, scanH)

    const { data } = scanCtx.getImageData(0, 0, scanW, scanH)
    const gray = new Uint8Array(scanW * scanH)
    for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
      gray[i] = Math.round(data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114)
    }

    let bounds: { x: number; y: number; w: number; h: number } | null = null
    for (const threshold of [150, 120, 180, 95]) {
      bounds = detectQrBounds(gray, scanW, scanH, threshold)
      if (bounds) break
    }
    if (!bounds) return sourceBlob

    const sx = Math.max(0, Math.round(bounds.x / scale))
    const sy = Math.max(0, Math.round(bounds.y / scale))
    const sw = Math.min(natW - sx, Math.round(bounds.w / scale))
    const sh = Math.min(natH - sy, Math.round(bounds.h / scale))
    if (sw < 40 || sh < 40) return sourceBlob

    const outSize = Math.min(720, Math.max(420, Math.max(sw, sh)))
    const outCanvas = document.createElement("canvas")
    outCanvas.width = outSize
    outCanvas.height = outSize
    const outCtx = outCanvas.getContext("2d")
    if (!outCtx) return sourceBlob

    outCtx.fillStyle = "#FFFFFF"
    outCtx.fillRect(0, 0, outSize, outSize)
    outCtx.drawImage(img, sx, sy, sw, sh, 0, 0, outSize, outSize)

    const cropped = await new Promise<Blob | null>((resolve) =>
      outCanvas.toBlob((blob) => resolve(blob), "image/png", 0.95)
    )
    return cropped || sourceBlob
  } catch {
    return sourceBlob
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
