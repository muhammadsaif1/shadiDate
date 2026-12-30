"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { pkr } from "@/lib/format";
import { useToast } from "@/components/Toast";

interface Plan {
  code: string; name: string; price_pkr: number; period_days: number;
  featured: boolean; max_photos: number; max_packages: number; perks: string[];
}
interface VendorLite {
  id: string; business_name: string; status: string;
  plan_code: string; featured_until: string | null;
}
interface Subscription {
  id: string; vendor_id: string; plan_code: string; status: string;
  starts_at: string; ends_at: string | null; amount_pkr: number;
  provider_ref: string | null; created_at: string;
}
interface ConfirmState { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }

const STATUS_LABEL: Record<string, string> = {
  active: "Active", expired: "Expired", cancelled: "Cancelled",
  past_due: "Pending verification",
};

/**
 * Vendor promotions: plan cards from vendor_plans (DB), current
 * subscriptions, and a payment-reference submission for paid plans.
 * Paid plans activate only after admin verifies the payment.
 */
export default function VendorPromotions() {
  const { toast } = useToast();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [vendors, setVendors] = useState<VendorLite[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [msg, setMsg] = useState("Loading promotions…");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ vendorId: "", planCode: "", method: "easypaisa", providerRef: "" });
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/vendor/promotions");
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(d.error ?? "Login as a vendor to manage promotions."); return; }
    setPlans(d.plans ?? []);
    setVendors(d.vendors ?? []);
    setSubs(d.subscriptions ?? []);
    setMsg("");
    setForm((f) => ({
      ...f,
      vendorId: f.vendorId || d.vendors?.[0]?.id || "",
      planCode: f.planCode || d.plans?.find((p: Plan) => p.price_pkr > 0)?.code || d.plans?.[0]?.code || "",
    }));
  }, []);
  useEffect(() => { load(); }, [load]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.code === form.planCode), [plans, form.planCode]);
  const vendorName = (id: string) =>
    vendors.find((v) => v.id === id)?.business_name ?? "Vendor";

  async function submit() {
    if (!selectedPlan) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/vendor/promotions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendorId: form.vendorId, planCode: form.planCode,
          method: selectedPlan.price_pkr > 0 ? form.method : undefined,
          providerRef: selectedPlan.price_pkr > 0 ? form.providerRef.trim() : "",
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Could not submit");
      toast(d.status === "active"
        ? "Free plan activated."
        : "Payment reference submitted — pending admin verification.");
      setForm((f) => ({ ...f, providerRef: "" }));
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Could not submit"); }
    finally { setBusy(false); }
  }

  function askSubmit() {
    if (!form.vendorId || !selectedPlan) {
      setMsg("Select your vendor and a plan first.");
      return;
    }
    if (selectedPlan.price_pkr > 0 && form.providerRef.trim().length < 3) {
      setMsg("Enter the payment reference / transaction ID from your Easypaisa, JazzCash or bank payment.");
      return;
    }
    setConfirm({
      title: selectedPlan.price_pkr > 0
        ? `Submit ${selectedPlan.name} payment?`
        : "Switch to the free plan?",
      body: selectedPlan.price_pkr > 0
        ? `${pkr(selectedPlan.price_pkr)} for ${selectedPlan.period_days} days via ${form.method}, reference ${form.providerRef.trim()}. Featured starts only after admin verifies this payment — the ${selectedPlan.period_days} days count from activation, not from today.`
        : "Featured placement will end immediately and your listing returns to the free plan.",
      confirmLabel: selectedPlan.price_pkr > 0 ? "Submit payment reference" : "Activate free plan",
      danger: selectedPlan.price_pkr === 0,
      onConfirm: submit,
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Promotions</h1>
        <Link className="btn-ghost" href="/vendor">← Vendor desk</Link>
      </div>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}

      {!msg && vendors.length === 0 && (
        <div className="card space-y-3">
          <p className="font-semibold">You have no vendor profile yet.</p>
          <p className="text-sm text-muted">
            Create your vendor profile first, then come back to choose a promotion plan.
          </p>
          <Link href="/vendor" className="btn">Create vendor profile</Link>
        </div>
      )}
      {!msg && plans.length === 0 && (
        <p className="card text-sm font-semibold">
          No promotion plans are available right now. Please check back later.
        </p>
      )}

      {plans.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <section key={plan.code} aria-label={plan.name}
              className={`card space-y-2 ${form.planCode === plan.code ? "ring-2 ring-brand-600" : ""}`}>
              <h2 className="text-xl font-extrabold">{plan.name}</h2>
              <p className="text-2xl font-extrabold">
                {plan.price_pkr > 0 ? pkr(plan.price_pkr) : "Free"}
                {plan.period_days > 0 &&
                  <span className="text-sm font-semibold text-muted"> / {plan.period_days} days</span>}
              </p>
              <ul className="list-inside list-disc space-y-1 text-sm text-muted">
                {(Array.isArray(plan.perks) ? plan.perks : []).map((perk) => (
                  <li key={perk}>{perk}</li>
                ))}
                <li>Up to {plan.max_photos} photos, {plan.max_packages} packages</li>
              </ul>
              <button type="button"
                className={form.planCode === plan.code ? "btn w-full" : "btn-ghost w-full"}
                aria-pressed={form.planCode === plan.code}
                onClick={() => setForm((f) => ({ ...f, planCode: plan.code }))}>
                {form.planCode === plan.code ? "Selected" : `Choose ${plan.name}`}
              </button>
            </section>
          ))}
        </div>
      )}

      {vendors.length > 0 && plans.length > 0 && (
        <section className="card space-y-3" aria-label="Activate a plan">
          <h2 className="text-xl font-extrabold">Activate a plan</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold">Your vendor
              <select value={form.vendorId}
                onChange={(e) => setForm((f) => ({ ...f, vendorId: e.target.value }))}>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.business_name} ({v.status}, current plan: {v.plan_code})
                  </option>
                ))}
              </select>
            </label>
            {selectedPlan && selectedPlan.price_pkr > 0 && (
              <>
                <label className="text-sm font-semibold">Payment method
                  <select value={form.method}
                    onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}>
                    <option value="easypaisa">Easypaisa</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="bank">Bank transfer</option>
                  </select>
                </label>
                <label className="text-sm font-semibold sm:col-span-2">
                  Payment reference / transaction ID
                  <input value={form.providerRef} maxLength={120}
                    placeholder="Reference from your payment receipt"
                    onChange={(e) => setForm((f) => ({ ...f, providerRef: e.target.value }))} />
                </label>
              </>
            )}
          </div>
          <div className="rounded-xl bg-brand-50 p-3 text-sm text-muted dark:bg-brand-800 dark:text-brand-100">
            <strong className="text-body dark:text-white">How it works:</strong>{" "}
            pay the exact plan amount using the payment details ShadiDate admin
            shared with you, then submit the reference here. An admin verifies the
            payment against the received amount and activates your plan — featured
            placement and its {selectedPlan?.period_days || ""} days start from
            activation, not from payment. The free plan activates immediately.
            Keep your payment receipt until activation is confirmed.
          </div>
          <button className="btn" disabled={busy || !form.vendorId || !selectedPlan}
            onClick={askSubmit}>
            {busy ? "Submitting…"
              : selectedPlan && selectedPlan.price_pkr > 0
                ? `Submit payment for ${selectedPlan.name}`
                : "Activate free plan"}
          </button>
        </section>
      )}

      <section className="card space-y-3" aria-label="Your subscriptions">
        <h2 className="text-xl font-extrabold">Your subscriptions</h2>
        {subs.length === 0 && (
          <p className="text-sm text-muted">
            No subscriptions yet. Your active, pending and expired plans will appear here.
          </p>
        )}
        {subs.map((s) => (
          <div key={s.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <span>
              <strong>{vendorName(s.vendor_id)}</strong> · {s.plan_code}
              <span className="chip ml-2">{STATUS_LABEL[s.status] ?? s.status}</span>
              <br />
              <span className="text-muted">
                {pkr(s.amount_pkr)}
                {s.provider_ref ? ` · ref ${s.provider_ref}` : ""}
                {" "}· submitted {new Date(s.created_at).toLocaleDateString()}
                {s.ends_at ? ` · ends ${new Date(s.ends_at).toLocaleDateString()}` : ""}
              </span>
            </span>
          </div>
        ))}
      </section>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true" aria-label={confirm.title}>
          <div className="card w-full max-w-md space-y-4">
            <h2 className="text-xl font-extrabold">{confirm.title}</h2>
            <p className="text-sm text-muted">{confirm.body}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
              <button className={confirm.danger ? "btn bg-red-700 hover:bg-red-800" : "btn"}
                onClick={() => { const fn = confirm.onConfirm; setConfirm(null); fn(); }}>
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
