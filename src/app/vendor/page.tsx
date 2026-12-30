"use client";
import { useCallback, useEffect, useState } from "react";
import AvailabilityCalendar from "@/components/AvailabilityCalendar";
import VendorBookings from "@/components/VendorBookings";
import AiDescriptionTool from "@/components/AiDescriptionTool";
import Link from "next/link";
import { useToast } from "@/components/Toast";

interface Ref { id: string; name: string }
interface Pkg { id: string; name: string; price_pkr: number; description: string | null }
interface Img { id: string; url: string }
interface VendorRow {
  id: string; business_name: string; slug: string; status: string; area: string | null;
  starting_price_pkr: number; capacity: number | null; description: string | null;
  contact_phone: string | null; whatsapp: string | null;
  category_id: string; city_id: string;
  packages: Pkg[]; blockedDates: string[]; images: Img[];
}

async function api(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method, headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data;
}

export default function VendorDesk() {
  const { toast } = useToast();
  const [loaded, setLoaded] = useState(false);
  const [cities, setCities] = useState<Ref[]>([]);
  const [categories, setCategories] = useState<Ref[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [msg, setMsg] = useState("Loading vendor desk…");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    businessName: "", categoryId: "", cityId: "", area: "", description: "",
    capacity: "", startingPricePkr: "", contactPhone: "", whatsapp: "",
  });
  const [pkg, setPkg] = useState({ name: "", pricePkr: "", description: "" });

  const selected = vendors.find((v) => v.id === selectedId);

  const load = useCallback(async () => {
    try {
      const [ref, mine] = await Promise.all([
        fetch("/api/reference").then((r) => r.json()),
        api("/api/vendor/vendors", "GET"),
      ]);
      setCities(ref.cities ?? []); setCategories(ref.categories ?? []);
      setVendors(mine.vendors ?? []);
      setLoaded(true);
      setMsg(ref.configured ? "" : "Supabase not configured yet — see README. Forms will work after setup.");
      if (mine.vendors?.length) setSelectedId((prev) => prev || mine.vendors[0].id);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Login required");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!selected) return;
    setForm({
      businessName: selected.business_name, categoryId: selected.category_id, cityId: selected.city_id,
      area: selected.area ?? "", description: selected.description ?? "",
      capacity: selected.capacity?.toString() ?? "",
      startingPricePkr: String(selected.starting_price_pkr),
      contactPhone: selected.contact_phone ?? "", whatsapp: selected.whatsapp ?? "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  async function save(submitForReview: boolean) {
    setBusy(true);
    try {
      const payload = {
        businessName: form.businessName, categoryId: form.categoryId || categories[0]?.id,
        cityId: form.cityId || cities[0]?.id, area: form.area, description: form.description,
        capacity: form.capacity ? Number(form.capacity) : null,
        startingPricePkr: Number(form.startingPricePkr || 0),
        contactPhone: form.contactPhone, whatsapp: form.whatsapp, submitForReview,
      };
      if (selected) {
        await api("/api/vendor/vendors", "PATCH", { id: selected.id, ...payload });
        toast(submitForReview ? "Submitted for admin review." : "Profile saved.");
        setMsg("");
      } else {
        const data = await api("/api/vendor/vendors", "POST", payload);
        setSelectedId(data.vendor.id);
        toast(submitForReview ? "Vendor created and submitted for admin review." : "Vendor draft created.");
        setMsg("");
      }
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Save failed"); }
    finally { setBusy(false); }
  }

  async function addPackage() {
    if (!selected) { setMsg("Create/save the vendor profile first."); return; }
    setBusy(true);
    try {
      await api("/api/vendor/packages", "POST", {
        vendorId: selected.id, name: pkg.name, pricePkr: Number(pkg.pricePkr || 0), description: pkg.description,
      });
      setPkg({ name: "", pricePkr: "", description: "" });
      toast("Package added.");
      setMsg("");
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Package failed"); }
    finally { setBusy(false); }
  }

  async function toggleDate(date: string) {
    if (!selected) return;
    const blocked = selected.blockedDates.includes(date);
    setBusy(true);
    try {
      await api("/api/vendor/availability", blocked ? "DELETE" : "POST", { vendorId: selected.id, date });
      setMsg(blocked ? `${date} unblocked — now available.` : `${date} blocked.`);
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Calendar update failed"); }
    finally { setBusy(false); }
  }

  async function uploadPhoto(file: File) {
    if (!selected) { setMsg("Create/save the vendor profile first."); return; }
    setBusy(true);
    try {
      const sign = await api("/api/cloudinary/sign", "POST");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("api_key", sign.apiKey);
      fd.append("timestamp", String(sign.timestamp));
      fd.append("folder", sign.folder);
      fd.append("signature", sign.signature);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${sign.cloudName}/image/upload`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message ?? "Cloudinary upload failed");
      await api("/api/vendor/images", "POST", {
        vendorId: selected.id, cloudinaryPublicId: data.public_id, url: data.secure_url,
      });
      setMsg("Photo uploaded.");
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Upload failed"); }
    finally { setBusy(false); }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Vendor desk</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/vendor/promotions" className="btn-ghost">Promotions</Link>
          <Link href="/vendor/payouts" className="btn-ghost">Payouts</Link>
        </div>
      </div>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}
      {loaded && vendors.length === 0 && (
        <div className="card space-y-2">
          <strong>No vendor profile yet</strong>
          <p className="text-sm text-muted">
            Create your first vendor profile below. NIC verification is required
            before listing, and an admin approves your profile before it goes public.
          </p>
        </div>
      )}

      {vendors.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {vendors.map((v) => (
            <button key={v.id} onClick={() => setSelectedId(v.id)}
              className={v.id === selectedId ? "btn" : "btn-ghost"}>
              {v.business_name} · {v.status}
            </button>
          ))}
          <button className="btn-ghost" onClick={() => { setSelectedId(""); setForm({
            businessName: "", categoryId: "", cityId: "", area: "", description: "",
            capacity: "", startingPricePkr: "", contactPhone: "", whatsapp: "",
          }); }}>+ New vendor</button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="font-extrabold">{selected ? "Edit vendor profile" : "Create vendor profile"}</h2>
          <input placeholder="Business name" value={form.businessName} onChange={set("businessName")} />
          <select value={form.categoryId} onChange={set("categoryId")}>
            <option value="">Select category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={form.cityId} onChange={set("cityId")}>
            <option value="">Select city</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input placeholder="Area (e.g. Qasimabad)" value={form.area} onChange={set("area")} />
          <textarea placeholder="Description" value={form.description} onChange={set("description")} />
          <input placeholder="Capacity (guests, halls only)" inputMode="numeric" value={form.capacity} onChange={set("capacity")} />
          <input placeholder="Starting price (PKR)" inputMode="numeric" value={form.startingPricePkr} onChange={set("startingPricePkr")} />
          <input placeholder="Contact phone (hidden until token paid)" value={form.contactPhone} onChange={set("contactPhone")} />
          <input placeholder="WhatsApp (hidden until token paid)" value={form.whatsapp} onChange={set("whatsapp")} />
          <div className="flex gap-3">
            <button className="btn" disabled={busy} onClick={() => save(false)}>Save draft</button>
            <button className="btn-ghost" disabled={busy} onClick={() => save(true)}>Submit for review</button>
          </div>
          <p className="text-xs text-muted">
            NIC-verified vendors only. Admin approves before your listing goes public.
            Public photos go to Cloudinary; NIC images never do.
          </p>
          {selected && (
            <label className="block text-sm font-semibold">
              Add public photo
              <input type="file" accept="image/jpeg,image/png,image/webp"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f); }} />
            </label>
          )}
          {selected && selected.images.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {selected.images.map((img) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={img.id} src={img.url} alt="Vendor" className="h-20 w-full rounded-lg object-cover" />
              ))}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="card space-y-3">
            <h2 className="font-extrabold">Packages</h2>
            {selected?.packages.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span>{p.name}</span><strong>Rs {p.price_pkr.toLocaleString()}</strong>
                <button className="text-red-600" disabled={busy} onClick={async () => {
                  await api("/api/vendor/packages", "DELETE", { id: p.id }); await load();
                }}>Delete</button>
              </div>
            ))}
            {!selected?.packages.length && <p className="text-sm text-muted">No packages yet.</p>}
            <input placeholder="Package name (e.g. Baraat full day)" value={pkg.name}
              onChange={(e) => setPkg({ ...pkg, name: e.target.value })} />
            <input placeholder="Price (PKR)" inputMode="numeric" value={pkg.pricePkr}
              onChange={(e) => setPkg({ ...pkg, pricePkr: e.target.value })} />
            <input placeholder="What is included?" value={pkg.description}
              onChange={(e) => setPkg({ ...pkg, description: e.target.value })} />
            <button className="btn w-full" disabled={busy} onClick={addPackage}>Add package</button>
          </div>

          <div className="space-y-2">
            <h2 className="font-extrabold">Availability calendar</h2>
            <p className="text-sm text-muted">Tap a green date to block it. Tap a blocked date below to unblock.</p>
            <AvailabilityCalendar blockedDates={selected?.blockedDates ?? []} onSelect={toggleDate} />
            {selected && selected.blockedDates.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selected.blockedDates.map((d) => (
                  <button key={d} className="btn-ghost px-2 py-1 text-sm" disabled={busy} onClick={() => toggleDate(d)}>
                    {d} ✕ unblock
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <VendorBookings />
      <AiDescriptionTool />
    </div>
  );
}
