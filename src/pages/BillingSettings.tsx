import { useCallback, useEffect, useState } from "react"
import type { User } from "@supabase/supabase-js"
import { Check, Copy, ExternalLink, RefreshCw, ShieldCheck, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OwnerStatusBadge } from "@/components/owner/OwnerDataPrimitives"
import { showToast } from "@/components/ui/toast"
import {
  EMPTY_PLATFORM_BILLING_SETTINGS,
  fetchMySubscription,
  fetchPlatformBillingSettings,
  fetchSubscriptionPlans,
  type OwnerSubscriptionInfo,
  type PlatformBillingSettings,
  type SubscriptionPlanRow,
} from "@/lib/admin"

const formatCurrency = (amount: number) =>
  `₱${Number(amount ?? 0).toLocaleString("en-PH", { maximumFractionDigits: 2 })}`

const MANUAL_CHANNELS = [
  { id: "gcash", label: "GCash" },
  { id: "maya", label: "Maya" },
  { id: "bank", label: "QRPh" },
] as const

function buildReference(email: string | undefined, planCode: string, cycle: "monthly" | "annual") {
  const slug = (email?.split("@")[0] || "OWNER").toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 10)
  return `BK-${planCode.toUpperCase()}-${cycle === "annual" ? "YR" : "MO"}-${slug || "OWNER"}`
}

export function BillingSettings({ user }: { user: User }) {
  const [subscription, setSubscription] = useState<OwnerSubscriptionInfo | null>(null)
  const [plans, setPlans] = useState<SubscriptionPlanRow[]>([])
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly")
  const [loading, setLoading] = useState(true)
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanRow | null>(null)
  const [selectedChannel, setSelectedChannel] = useState<(typeof MANUAL_CHANNELS)[number]["id"]>("gcash")
  const [platformBilling, setPlatformBilling] = useState<PlatformBillingSettings>({
    ...EMPTY_PLATFORM_BILLING_SETTINGS,
  })

  const reloadBilling = useCallback(async () => {
    setLoading(true)
    try {
      const [mySub, publicPlans, nextBilling] = await Promise.all([
        fetchMySubscription(),
        fetchSubscriptionPlans(false),
        fetchPlatformBillingSettings(),
      ])
      setSubscription(mySub)
      setPlans(publicPlans.filter((p) => p.is_public))
      setPlatformBilling(nextBilling)
    } catch {
      // Ignore if preview user
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reloadBilling()
  }, [reloadBilling, user.id])

  const currentCode = subscription?.plan_code || "starter"
  const selectedPrice = selectedPlan
    ? billingCycle === "annual"
      ? selectedPlan.annual_price_php
      : selectedPlan.monthly_price_php
    : 0
  const enabledChannels = MANUAL_CHANNELS.filter((ch) => {
    if (ch.id === "gcash") return platformBilling.gcash_enabled
    if (ch.id === "maya") return platformBilling.maya_enabled
    return platformBilling.bank_enabled
  })
  const effectiveChannel = enabledChannels.some((c) => c.id === selectedChannel)
    ? selectedChannel
    : (enabledChannels[0]?.id ?? null)
  const selectedChannelLabel =
    enabledChannels.find((c) => c.id === effectiveChannel)?.label || "Manual Transfer"
  const referenceCode = selectedPlan ? buildReference(user.email, selectedPlan.code, billingCycle) : ""
  const activeAccount =
    effectiveChannel === "gcash"
      ? {
          bankLabel: "",
          name: platformBilling.gcash_name,
          number: platformBilling.gcash_number,
          qrUrl: platformBilling.gcash_qr_url,
        }
      : effectiveChannel === "maya"
        ? {
            bankLabel: "",
            name: platformBilling.maya_name,
            number: platformBilling.maya_number,
            qrUrl: platformBilling.maya_qr_url,
          }
        : effectiveChannel === "bank"
          ? {
              bankLabel: platformBilling.bank_name,
              name: platformBilling.bank_account_name,
              number: platformBilling.bank_account_number,
              qrUrl: platformBilling.bank_qr_url,
            }
          : { bankLabel: "", name: "", number: "", qrUrl: "" }

  const handleCopyDetails = async () => {
    if (!selectedPlan) return
    const text = [
      "Bookora PH Subscription Payment",
      `Reference: ${referenceCode}`,
      `Account Email: ${user.email || "—"}`,
      `Plan: ${selectedPlan.name} (${billingCycle === "annual" ? "Annual" : "Monthly"})`,
      `Amount: ${formatCurrency(selectedPrice)}`,
      `Method: ${selectedChannelLabel}`,
    ].join("\n")
    try {
      await navigator.clipboard.writeText(text)
      showToast("Payment details copied! Send this with your transfer receipt.", "success")
    } catch {
      showToast("Could not copy to clipboard.", "error")
    }
  }

  return (
    <section className="admin-section">
      <div className="dashboard-page-heading">
        <div>
          <p className="dashboard-kicker">Plan & Subscription</p>
          <h1>Billing</h1>
          <p>Manage your Bookora PH plan with manual GCash, Maya, or Bank Transfer settlement (₱0 gateway fee).</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void reloadBilling()} disabled={loading}>
          <RefreshCw data-icon="inline-start" size={14} />
          Refresh Status
        </Button>
      </div>

      <article className="admin-card">
        <div className="panel-heading">
          <div>
            <h2>Current Subscription</h2>
            <p>{subscription?.plan_description || "Your active Bookora workspace subscription."}</p>
          </div>
          <div className="admin-inline-badges">
            <OwnerStatusBadge label={subscription?.plan_name || "Starter"} tone="warning" />
            <OwnerStatusBadge label={subscription?.status || "active"} tone="success" />
          </div>
        </div>

        {loading ? (
          <p className="admin-muted">Loading subscription details…</p>
        ) : (
          <div className="admin-detail-grid">
            <div className="admin-kv">
              <span>Active Plan</span>
              <strong>
                {subscription?.plan_name || "Starter"} ({formatCurrency(subscription?.amount_php ?? 249)}/
                {subscription?.billing_cycle || "monthly"})
              </strong>
            </div>
            <div className="admin-kv">
              <span>Billing Method</span>
              <strong>Manual Transfer (GCash / Maya / Bank)</strong>
            </div>
            <div className="admin-kv">
              <span>Renewal / Period End</span>
              <strong>
                {subscription?.current_period_end
                  ? new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(
                      new Date(subscription.current_period_end)
                    )
                  : "Ongoing"}
              </strong>
            </div>
          </div>
        )}
      </article>

      {selectedPlan && (
        <article className="admin-card" style={{ borderColor: "#FF6B57" }}>
          <div className="panel-heading">
            <div>
              <h2>
                {selectedPlan.name} ({billingCycle === "annual" ? "Annual" : "Monthly"}) · {formatCurrency(selectedPrice)}
              </h2>
              <p>Ref: <strong>{referenceCode}</strong> · ₱0 gateway fee</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setSelectedPlan(null)}>
              Close
            </Button>
          </div>

          {enabledChannels.length > 0 ? (
            <>
              {enabledChannels.length > 1 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                  {enabledChannels.map((ch) => (
                    <Button
                      key={ch.id}
                      type="button"
                      variant={effectiveChannel === ch.id ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedChannel(ch.id)}
                    >
                      <Wallet size={14} data-icon="inline-start" />
                      {ch.label}
                    </Button>
                  ))}
                </div>
              )}

              <div
                style={{
                  marginTop: 16,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 6,
                  textAlign: "center",
                }}
              >
                {activeAccount.bankLabel && (
                  <small style={{ fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>
                    {activeAccount.bankLabel}
                  </small>
                )}
                {activeAccount.name && <strong style={{ fontSize: 16 }}>{activeAccount.name}</strong>}
                {activeAccount.number && (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <code style={{ fontSize: 16, fontWeight: 800 }}>{activeAccount.number}</code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(activeAccount.number)
                        showToast(`${selectedChannelLabel} number copied!`, "success")
                      }}
                    >
                      <Copy size={13} data-icon="inline-start" /> Copy
                    </Button>
                  </div>
                )}
                {activeAccount.qrUrl && (
                  <img
                    src={activeAccount.qrUrl}
                    alt={`${selectedChannelLabel} QR`}
                    style={{
                      width: 230,
                      height: 230,
                      objectFit: "contain",
                      borderRadius: 10,
                      marginTop: 6,
                      background: "#FFFFFF",
                    }}
                  />
                )}
                {!activeAccount.name && !activeAccount.number && !activeAccount.qrUrl && (
                  <p className="admin-muted">
                    Contact Bookora PH support for the latest {selectedChannelLabel} details.
                  </p>
                )}
              </div>
            </>
          ) : (
            <p className="admin-muted" style={{ marginTop: 12 }}>
              No payment channels are enabled yet. Please contact Bookora PH support.
            </p>
          )}

          <p style={{ margin: "14px 0 12px", fontSize: 13, color: "#475569", textAlign: "center" }}>
            Send your receipt
            {platformBilling.support_contact ? ` to ${platformBilling.support_contact}` : " to Bookora PH support"}
            {platformBilling.instructions ? `. ${platformBilling.instructions}` : "."}
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
            <Button type="button" onClick={() => void handleCopyDetails()}>
              <Copy size={14} data-icon="inline-start" />
              Copy Payment Details
            </Button>
            {/^https?:\/\//i.test(platformBilling.support_contact || "") && (
              <Button
                type="button"
                variant="outline"
                onClick={() => window.open(platformBilling.support_contact, "_blank", "noopener,noreferrer")}
              >
                <ExternalLink size={14} data-icon="inline-start" />
                Open Support Link
              </Button>
            )}
          </div>
        </article>
      )}

      <div className="admin-segmented">
        <button
          type="button"
          className={billingCycle === "monthly" ? "active" : ""}
          onClick={() => setBillingCycle("monthly")}
        >
          Monthly Billing
        </button>
        <button
          type="button"
          className={billingCycle === "annual" ? "active" : ""}
          onClick={() => setBillingCycle("annual")}
        >
          Annual Billing (Save ~17%)
        </button>
      </div>

      <div className="admin-plans-grid">
        {plans.map((plan) => {
          const isCurrent = plan.code === currentCode
          const price = billingCycle === "annual" ? plan.annual_price_php : plan.monthly_price_php
          return (
            <article className="admin-card admin-plan-card" key={plan.code}>
              <div className="admin-plan-card-head">
                <div>
                  <div className="admin-inline-badges">
                    {isCurrent && <OwnerStatusBadge label="Current Plan" tone="success" />}
                    {billingCycle === "annual" && plan.monthly_price_php > 0 && plan.annual_price_php < plan.monthly_price_php * 12 && (
                      <OwnerStatusBadge label="Save 17%" tone="warning" />
                    )}
                  </div>
                  <h3>{plan.name}</h3>
                  <p className="admin-muted">{plan.description}</p>
                </div>
                <div className="admin-plan-price">
                  {billingCycle === "annual" && plan.monthly_price_php > 0 && plan.annual_price_php < plan.monthly_price_php * 12 && (
                    <small style={{ textDecoration: "line-through", marginRight: 6 }}>
                      {formatCurrency(plan.monthly_price_php * 12)}
                    </small>
                  )}
                  <strong>{formatCurrency(price)}</strong>
                  <small>/{billingCycle === "annual" ? "year" : "month"}</small>
                  {price > 0 && (
                    <div className="admin-muted" style={{ fontSize: 12 }}>
                      Manual transfer · ₱0 fee
                    </div>
                  )}
                </div>
              </div>

              <ul className="admin-plan-features">
                {plan.features.map((feat) => (
                  <li key={feat}>
                    <Check size={14} /> {feat}
                  </li>
                ))}
              </ul>

              {isCurrent ? (
                price > 0 ? (
                  <Button type="button" variant="outline" onClick={() => setSelectedPlan(plan)}>
                    <Wallet data-icon="inline-start" size={14} />
                    Renew / Pay Manually
                  </Button>
                ) : (
                  <Button type="button" variant="outline" disabled>
                    <ShieldCheck data-icon="inline-start" />
                    Active Plan
                  </Button>
                )
              ) : price <= 0 ? (
                <Button type="button" variant="outline" disabled>
                  Free Tier
                </Button>
              ) : (
                <Button type="button" onClick={() => setSelectedPlan(plan)}>
                  <Wallet data-icon="inline-start" size={14} />
                  Pay {formatCurrency(price)} Manually
                </Button>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
