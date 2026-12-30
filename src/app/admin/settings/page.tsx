"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import { VENDOR_PLANS } from "@/lib/phase4-logic.mjs";
import type { CouponRow } from "@/lib/db-types";
import { useToast } from "@/components/Toast";

interface ConfirmState { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }

interface VendorLite { id: string; business_name: string; status: string;
  commission_rate: number; plan_code: string; featured_until: string | null }

/** Admin: commission settings, vendor plans/featured, coupon deals. */
export default function AdminSettings() {
  const { toast } = useToast();
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [msg, setMsg] = useState("Loading…");
  const [vendors, setVendors] = useState<VendorLite[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [tokenRate, setTokenRate] = useState("20");
  const [defaults, setDefaults] = useState<Record<string, string>>({
    "Halls & Marquees": "5", "Caterers": "7", "Decorators": "8", "default": "10" });
  const [planForm, setPlanForm] = useState({ vendorId: "", planCode: "featured_monthly",
    commissionRate: "", amountPkr: "3000", providerRef: "" });
  const [couponForm, setCouponForm] = useState({ code: "", kind: "percent", value: "10",
    maxDiscountPkr: "10000", maxUses: "100", perUserLimit: "1", city: "", category: "" });

  const load = useCallback(async () => {
    const [s, c] = await Promise.all([
      fetch("/api/admin/settings").then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch("/api/admin/coupons").then((r) => r.ok ? r.json() : null).catch(() => null),
    ]);
    if (!s) { setMsg("Admin login and a connected database are required to manage settings, plans and coupons."); return; }
    setMsg("");
    setVendors(s.vendors ?? []);
    setCoupons(c?.coupons ?? []);
    for (const row of s.settings ?? []) {
      if (row.key === "token_rate") setTokenRate(String(Math.round(Number(row.value) * 100)));
      if (row.key === "commission_defaults")
        setDefaults(Object.fromEntries(Object.entries(row.value as Record<string, number>)
          .map(([k, v]) => [k, String(Math.round(v * 100))])));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function post(url: string, body: Record<string, unknown>, okText: string) {
    const res = await fetch(url, { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (res.ok) { toast(okText); setMsg(""); await load(); }
    else setMsg(d.error ?? "Failed");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Commission, plans &amp; deals</h1>
        <Link className="btn-ghost" href="/admin">← Admin</Link>
      </div>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}

      <section className="card space-y-3" aria-label="Commission settings">
        <h2 className="text-xl font-extrabold">Commission &amp; token settings</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm font-semibold">Token % of payable
            <input type="number" min={5} max={50} value={tokenRate}
              onChange={(e) => setTokenRate(e.target.value)} /></label>
          {Object.keys(defaults).map((k) => (
            <label key={k} className="text-sm font-semibold">{k} commission %
              <input type="number" min={0} max={50} value={defaults[k]}
                onChange={(e) => setDefaults({ ...defaults, [k]: e.target.value })} /></label>))}
        </div>
        <button className="btn" onClick={() => post("/api/admin/settings", {
          kind: "settings", tokenRate: Number(tokenRate) / 100,
          commissionDefaults: Object.fromEntries(Object.entries(defaults)
            .map(([k, v]) => [k, Number(v) / 100])),
        }, "Settings saved.")}>Save settings</button>
        <p className="text-xs text-muted">Per-vendor commission (below) always overrides category defaults.</p>
      </section>

      <section className="card space-y-3" aria-label="Vendor plans">
        <h2 className="text-xl font-extrabold">Vendor plan / featured</h2>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          {VENDOR_PLANS.map((p) => (
            <div key={p.code} className="rounded-xl bg-brand-50 p-3 dark:bg-brand-800">
              <strong>{p.name}</strong><br />{p.pricePkr ? `${pkr(p.pricePkr)} / ${p.periodDays} days` : "Free"}
              <ul className="mt-1 list-inside list-disc text-muted">
                {p.perks.map((perk) => <li key={perk}>{perk}</li>)}</ul>
            </div>))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-semibold">Vendor
            <select value={planForm.vendorId}
              onChange={(e) => setPlanForm({ ...planForm, vendorId: e.target.value })}>
              <option value="">Select vendor…</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>
                {v.business_name} ({v.status}, {v.plan_code})</option>)}
            </select></label>
          <label className="text-sm font-semibold">Plan
            <select value={planForm.planCode}
              onChange={(e) => setPlanForm({ ...planForm, planCode: e.target.value })}>
              {VENDOR_PLANS.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select></label>
          <label className="text-sm font-semibold">Commission % (blank = unchanged)
            <input type="number" min={0} max={50} value={planForm.commissionRate}
              onChange={(e) => setPlanForm({ ...planForm, commissionRate: e.target.value })} /></label>
          <label className="text-sm font-semibold">Amount paid (Rs)
            <input type="number" min={0} value={planForm.amountPkr}
              onChange={(e) => setPlanForm({ ...planForm, amountPkr: e.target.value })} /></label>
          <label className="text-sm font-semibold">Payment reference
            <input value={planForm.providerRef} maxLength={120}
              onChange={(e) => setPlanForm({ ...planForm, providerRef: e.target.value })} /></label>
        </div>
        <p className="text-sm text-muted">
          Vendor promotion payments submitted from Vendor → Promotions wait as
          pending-verification subscriptions. Verify the Easypaisa / JazzCash / bank
          payment first, then apply the plan here with the amount and reference the
          vendor submitted — featured starts from activation.
        </p>
        <button className="btn" disabled={!planForm.vendorId}
          onClick={() => setConfirm({
            title: "Apply this vendor plan?",
            body: "Featured sorting applies immediately. Make sure the vendor payment has been verified before activating a paid plan.",
            confirmLabel: "Apply plan",
            onConfirm: () => post("/api/admin/settings", {
            kind: "vendor_plan", vendorId: planForm.vendorId, planCode: planForm.planCode,
            commissionRate: planForm.commissionRate === "" ? undefined : Number(planForm.commissionRate) / 100,
            amountPkr: Number(planForm.amountPkr) || 0, providerRef: planForm.providerRef,
            }, "Vendor plan updated — featured sorting applies immediately."),
          })}>
          Apply plan</button>
      </section>

      <section className="card space-y-3" aria-label="Coupon deals">
        <h2 className="text-xl font-extrabold">Platform-deal coupons (anti-bypass)</h2>
        <p className="text-sm text-muted">Discounts that exist only inside a ShadiDate token booking —
          booking direct with the vendor costs more. Codes are never publicly listable.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold">Code
            <input value={couponForm.code} maxLength={40} placeholder="EID10"
              onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} /></label>
          <label className="text-sm font-semibold">Kind
            <select value={couponForm.kind}
              onChange={(e) => setCouponForm({ ...couponForm, kind: e.target.value })}>
              <option value="percent">Percent %</option><option value="fixed">Fixed Rs</option>
            </select></label>
          <label className="text-sm font-semibold">Value
            <input type="number" min={1} value={couponForm.value}
              onChange={(e) => setCouponForm({ ...couponForm, value: e.target.value })} /></label>
          <label className="text-sm font-semibold">Max discount (Rs)
            <input type="number" min={0} value={couponForm.maxDiscountPkr}
              onChange={(e) => setCouponForm({ ...couponForm, maxDiscountPkr: e.target.value })} /></label>
          <label className="text-sm font-semibold">Max total uses
            <input type="number" min={1} value={couponForm.maxUses}
              onChange={(e) => setCouponForm({ ...couponForm, maxUses: e.target.value })} /></label>
          <label className="text-sm font-semibold">Per-user limit
            <input type="number" min={1} value={couponForm.perUserLimit}
              onChange={(e) => setCouponForm({ ...couponForm, perUserLimit: e.target.value })} /></label>
          <label className="text-sm font-semibold">City (blank = all)
            <input value={couponForm.city} maxLength={60}
              onChange={(e) => setCouponForm({ ...couponForm, city: e.target.value })} /></label>
          <label className="text-sm font-semibold">Category (blank = all)
            <input value={couponForm.category} maxLength={60}
              onChange={(e) => setCouponForm({ ...couponForm, category: e.target.value })} /></label>
        </div>
        <button className="btn" disabled={couponForm.code.length < 3}
          onClick={() => post("/api/admin/coupons", {
            code: couponForm.code, kind: couponForm.kind, value: Number(couponForm.value),
            maxDiscountPkr: Number(couponForm.maxDiscountPkr) || null,
            maxUses: Number(couponForm.maxUses) || null,
            perUserLimit: Number(couponForm.perUserLimit) || null,
            city: couponForm.city || null, category: couponForm.category || null,
          }, "Coupon created.")}>Create coupon</button>
        <div className="space-y-2">
          {coupons.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
              <span><strong>{c.code}</strong> · {c.kind === "percent" ? `${c.value}%` : pkr(c.value)}
                {" "}· used {c.uses_count}{c.max_uses ? `/${c.max_uses}` : ""}
                {c.city ? ` · ${c.city}` : ""}{c.category ? ` · ${c.category}` : ""}</span>
              <button className="btn-ghost px-3 py-1.5"
                onClick={() => c.is_active
                  ? setConfirm({
                      title: `Deactivate coupon ${c.code}?`,
                      body: "Customers will no longer be able to use this code in new bookings.",
                      confirmLabel: "Deactivate coupon", danger: true,
                      onConfirm: () => post("/api/admin/coupons",
                        { kind: "toggle", id: c.id, isActive: false }, "Coupon deactivated."),
                    })
                  : post("/api/admin/coupons",
                      { kind: "toggle", id: c.id, isActive: true }, "Coupon activated.")}>
                {c.is_active ? "Deactivate" : "Activate"}</button>
            </div>))}
          {!coupons.length && <p className="text-sm text-muted">No live coupons yet.</p>}
        </div>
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
    </div>);
}
