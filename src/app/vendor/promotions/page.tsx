"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { pkr } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { payT, type PayKey } from "@/lib/i18n-payments";
import PaymentPanel from "../../book/payment-panel";

interface Plan {
  code: string; name: string; price_pkr: number; period_days: number;
  featured: boolean; max_photos: number; max_packages: number; perks: string[];
}
interface VendorLite {
  id: string; business_name: string; status: string;
  plan_code: string; featured_until: string | null;
}
interface PremiumRequest {
  id: string; vendor_id: string; plan_code: string; amount_pkr: number;
  status: string; review_reason: string | null; created_at: string;
}
interface Subscription {
  id: string; vendor_id: string; plan_code: string; status: string;
  ends_at: string | null; amount_pkr: number; created_at: string;
}

/**
 * Vendor promotions / premium (Phase 6): plans + prices from vendor_plans
 * in the DB. Paid plan = premium request -> pay platform account shown at
 * payment stage -> submit transaction ID (+ optional screenshot) -> admin
 * verifies -> featured starts. Free plan activates immediately.
 */
export default function VendorPromotions() {
  const { toast } = useToast();
  const { lang } = useLang();
  const t = (k: PayKey) => payT(lang, k);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [vendors, setVendors] = useState<VendorLite[]>([]);
  const [requests, setRequests] = useState<PremiumRequest[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [vendorId, setVendorId] = useState("");
  const [planCode, setPlanCode] = useState("");
  const [payRequestId, setPayRequestId] = useState("");
  const [confirmFree, setConfirmFree] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/premium");
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(d.error ?? t("loginRequired")); return; }
    setPlans(d.plans ?? []);
    setVendors(d.vendors ?? []);
    setRequests(d.requests ?? []);
    setSubs(d.subscriptions ?? []);
    setMsg(d.migrationRequired ? t("migrationRequired") : "");
    setVendorId((v) => v || d.vendors?.[0]?.id || "");
    setPlanCode((p) => p
      || d.plans?.find((x: Plan) => x.price_pkr > 0)?.code
      || d.plans?.[0]?.code || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  useEffect(() => { load(); }, [load]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.code === planCode), [plans, planCode]);
  const vendorName = (id: string) =>
    vendors.find((v) => v.id === id)?.business_name ?? t("vendor");
  const statusLabel = (s: string) => t(
    s === "pending" ? "statusPending" : s === "approved" ? "statusApproved"
    : s === "rejected" ? "statusRejected" : s === "cancelled" ? "statusCancelled"
    : s === "expired" ? "statusExpired" : "statusPending");

  async function requestPlan() {
    if (!vendorId || !selectedPlan) return;
    setBusy(true); setMsg("");
    try {
      const res = await fetch("/api/premium", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendorId, planCode }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(d.code === "migration_required"
          ? t("migrationRequired") : d.error || t("somethingWrong"));
      if (d.status === "active") {
        toast(t("premiumApproved"));
        setPayRequestId("");
      } else if (d.premiumRequestId) {
        setPayRequestId(d.premiumRequestId);
      }
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t("somethingWrong"));
    } finally { setBusy(false); setConfirmFree(false); }
  }

  async function cancelRequest(id: string) {
    setBusy(true); setMsg("");
    try {
      const res = await fetch("/api/premium", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", premiumRequestId: id }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || t("somethingWrong"));
      if (payRequestId === id) setPayRequestId("");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">{t("promotionsTitle")}</h1>
        <span className="flex gap-2">
          <Link className="btn-ghost" href="/vendor/bank-accounts">
            {t("bankAccountsTitle")}</Link>
          <Link className="btn-ghost" href="/vendor">← Vendor desk</Link>
        </span>
      </div>
      {msg && <p role="alert" className="card text-sm font-semibold">{msg}</p>}

      {vendors.length === 0 && !msg && (
        <div className="card space-y-3">
          <p className="font-semibold">You have no vendor profile yet.</p>
          <Link href="/vendor" className="btn">Create vendor profile</Link>
        </div>)}

      {plans.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <section key={plan.code} aria-label={plan.name}
              className={`card space-y-2 ${planCode === plan.code ? "ring-2 ring-brand-600" : ""}`}>
              <h2 className="text-xl font-extrabold">{plan.name}</h2>
              <p className="text-2xl font-extrabold">
                {plan.price_pkr > 0 ? pkr(plan.price_pkr) : t("freePlan")}
                {plan.period_days > 0 && (
                  <span className="text-sm font-semibold text-muted">
                    {" "}/ {plan.period_days} {t("perDays")}</span>)}
              </p>
              <ul className="list-inside list-disc space-y-1 text-sm text-muted">
                {(Array.isArray(plan.perks) ? plan.perks : []).map((perk) => (
                  <li key={perk}>{perk}</li>))}
                <li>Up to {plan.max_photos} photos, {plan.max_packages} packages</li>
              </ul>
              <button type="button" aria-pressed={planCode === plan.code}
                className={planCode === plan.code ? "btn w-full" : "btn-ghost w-full"}
                onClick={() => setPlanCode(plan.code)}>
                {planCode === plan.code ? "✓" : plan.name}
              </button>
            </section>))}
        </div>)}

      {vendors.length > 0 && selectedPlan && (
        <section className="card space-y-3" aria-label={t("choosePlan")}>
          <h2 className="text-xl font-extrabold">{t("choosePlan")}</h2>
          <label className="block text-sm font-semibold sm:max-w-md">{t("vendor")}
            <select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.business_name} ({v.status}, {t("currentPlan")}: {v.plan_code})
                </option>))}
            </select></label>
          <p className="text-sm text-muted">
            {selectedPlan.price_pkr > 0
              ? `${pkr(selectedPlan.price_pkr)} / ${selectedPlan.period_days} ${t("perDays")}. ${t("premiumPending")}`
              : t("freePlan")}
          </p>
          <button className="btn" disabled={busy || !vendorId}
            onClick={() => selectedPlan.price_pkr > 0
              ? requestPlan() : setConfirmFree(true)}>
            {busy ? t("submitting")
              : `${t("requestPlan")}: ${selectedPlan.name}`}
          </button>
        </section>)}

      {payRequestId && (
        <PaymentPanel premiumRequestId={payRequestId} onSubmitted={load} />)}

      <section className="card space-y-3" aria-label={t("myRequests")}>
        <h2 className="text-xl font-extrabold">{t("myRequests")}</h2>
        {requests.length === 0 && (
          <p className="text-sm text-muted">—</p>)}
        {requests.map((r) => (
          <div key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <span>
              <strong>{vendorName(r.vendor_id)}</strong> · {r.plan_code}
              <span className="chip ml-2">{statusLabel(r.status)}</span>
              <br />
              <span className="text-muted">
                {pkr(r.amount_pkr)} · {new Date(r.created_at).toLocaleDateString()}
                {r.review_reason ? ` · ${t("reason")}: ${r.review_reason}` : ""}
              </span>
            </span>
            {r.status === "pending" && (
              <span className="flex gap-2">
                <button className="btn px-3 py-1.5" disabled={busy}
                  onClick={() => setPayRequestId(r.id)}>{t("payPremiumTitle")}</button>
                <button className="btn-ghost px-3 py-1.5" disabled={busy}
                  onClick={() => cancelRequest(r.id)}>{t("cancelRequest")}</button>
              </span>)}
          </div>))}
        {subs.map((s) => (
          <div key={s.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <span>
              <strong>{vendorName(s.vendor_id)}</strong> · {s.plan_code}
              <span className="chip ml-2">{s.status}</span>
              <br />
              <span className="text-muted">
                {pkr(s.amount_pkr)}
                {s.ends_at ? ` · ${new Date(s.ends_at).toLocaleDateString()}` : ""}
              </span>
            </span>
          </div>))}
      </section>

      {confirmFree && selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true" aria-label={selectedPlan.name}>
          <div className="card w-full max-w-md space-y-4">
            <h2 className="text-xl font-extrabold">{selectedPlan.name}</h2>
            <p className="text-sm text-muted">
              Featured placement will end immediately and your listing returns
              to the free plan.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirmFree(false)}>
                {t("cancel")}</button>
              <button className="btn bg-red-700 hover:bg-red-800" disabled={busy}
                onClick={requestPlan}>{t("requestPlan")}</button>
            </div>
          </div>
        </div>)}
    </div>);
}
