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
  { id: "bank", label: "Bank Transfer (InstaPay)" },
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
  const selectedChannelLabel =
    MANUAL_CHANNELS.find((c) => c.id === selectedChannel)?.label || "GCash"
  const referenceCode = selectedPlan ? buildReference(user.email, selectedPlan.code, billingCycle) : ""
  const activeAccount =
    selectedChannel === "gcash"
      ? {
          bankLabel: "",
          name: platformBilling.gcash_name,
          number: platformBilling.gcash_number,
          qrUrl: platformBilling.gcash_qr_url,
        }
      : selectedChannel === "maya"
        ? {
            bankLabel: "",
            name: platformBilling.maya_name,
            number: platformBilling.maya_number,
            qrUrl: platformBilling.maya_qr_url,
          }
        : {
            bankLabel: platformBilling.bank_name,
            name: platformBilling.bank_account_name,
            number: platformBilling.bank_account_number,
            qrUrl: platformBilling.bank_qr_url,
          }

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
                Manual Payment · {selectedPlan.name} ({billingCycle === "annual" ? "Annual" : "Monthly"})
              </h2>
              <p>Send the exact plan amount below with ₱0 gateway fee and share your receipt with Bookora PH support.</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setSelectedPlan(null)}>
              Close
            </Button>
          </div>

          <div className="admin-detail-grid" style={{ marginTop: 12 }}>
            <div className="admin-kv">
              <span>Exact Amount Due</span>
              <strong>{formatCurrency(selectedPrice)}</strong>
            </div>
            <div className="admin-kv">
              <span>Reference Code</span>
              <strong>{referenceCode}</strong>
            </div>
            <div className="admin-kv">
              <span>Account Email</span>
              <strong>{user.email || "—"}</strong>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            {MANUAL_CHANNELS.map((ch) => (
              <Button
                key={ch.id}
                type="button"
                variant={selectedChannel === ch.id ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedChannel(ch.id)}
              >
                <Wallet size={14} data-icon="inline-start" />
                {ch.label}
              </Button>
            ))}
          </div>

          {(activeAccount.name || activeAccount.number || activeAccount.qrUrl) && (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                borderRadius: 12,
                border: "1px solid #E5E7EB",
                background: "#FAFAFB",
                display: "flex",
                flexWrap: "wrap",
                gap: 16,
                alignItems: "center",
              }}
            >
              {activeAccount.qrUrl && (
                <img
                  src={activeAccount.qrUrl}
                  alt={`${selectedChannelLabel} QR`}
                  style={{
                    width: 170,
                    height: 170,
                    objectFit: "contain",
                    borderRadius: 10,
                    border: "1px solid #E5E7EB",
                    background: "#FFFFFF",
                  }}
                />
              )}
              <div style={{ display: "grid", gap: 6, flex: 1, minWidth: 200 }}>
                {activeAccount.bankLabel && (
                  <small style={{ fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>
                    {activeAccount.bankLabel}
                  </small>
                )}
                {activeAccount.name && <strong style={{ fontSize: 15 }}>{activeAccount.name}</strong>}
                {activeAccount.number && (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <code style={{ fontSize: 15, fontWeight: 700 }}>{activeAccount.number}</code>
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
              </div>
            </div>
          )}

          <ol style={{ margin: "14px 0", paddingLeft: 18, fontSize: 13.5, lineHeight: 1.7, color: "#475569" }}>
            <li>
              Transfer exactly <strong>{formatCurrency(selectedPrice)}</strong> via{" "}
              <strong>{selectedChannelLabel}</strong>
              {activeAccount.number ? ` (${activeAccount.number})` : ""}.
            </li>
            <li>
              Include reference <strong>{referenceCode}</strong> in your transfer note or message.
            </li>
            <li>
              Send your payment screenshot
              {platformBilling.support_contact ? ` to ${platformBilling.support_contact}` : " to Bookora PH support"}.{" "}
              {platformBilling.instructions || "Once verified, your plan updates here automatically."}
            </li>
          </ol>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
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
