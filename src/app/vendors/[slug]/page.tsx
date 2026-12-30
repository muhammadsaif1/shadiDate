import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import AvailabilityCalendarClient from "./calendar-client";
import { getVendorBySlug } from "@/lib/vendors-repo";
import { pkr } from "@/lib/format";
import { summariseReviews } from "@/lib/ai/logic";
import ChatWithVendorButton from "@/components/ChatWithVendorButton";
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { vendor } = await getVendorBySlug(slug);
  if (!vendor) return { title: "Vendor not found" };
  return { title: `${vendor.businessName} — ${vendor.category} in ${vendor.city}`,
    description: `${vendor.businessName}, ${vendor.area}, ${vendor.city}. Packages from ${pkr(vendor.startingPricePkr)}. Check date availability and book with token.` };
}
export default async function VendorPage({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams;
  const { vendor } = await getVendorBySlug(slug);
  if (!vendor) notFound();
  const token = Math.round(vendor.startingPricePkr * 0.2);
  return (
    <div className="space-y-6">
      <div className="relative h-52 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 to-gold-600 sm:h-64">
        {vendor.gallery[0]
          ? <Image src={vendor.gallery[0]} alt={vendor.businessName} fill sizes="100vw" className="object-cover" priority />
          : <div className="flex h-full items-center justify-center text-2xl font-extrabold text-white/90">{vendor.category}</div>}
      </div>
      {vendor.gallery.length > 1 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {vendor.gallery.slice(1, 5).map((src) => (
            <div key={src} className="relative h-24 overflow-hidden rounded-xl">
              <Image src={src} alt={`${vendor.businessName} gallery`} fill sizes="25vw" className="object-cover" loading="lazy" />
            </div>))}
        </div>)}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4">
          <div className="card">
            <h1 className="break-words text-3xl font-extrabold">{vendor.businessName}</h1>
            <p className="text-muted">{vendor.category} · {vendor.area}, {vendor.city} · ★ {vendor.rating || "New"} ({vendor.reviews} reviews)
              {vendor.capacity ? ` · up to ${vendor.capacity} guests` : ""}</p>
            {vendor.description && <p className="mt-4 break-words">{vendor.description}</p>}
            <p className="mt-3 text-sm text-muted">Vendor contact is revealed after token payment — this protects your booking and prevents bypass.</p>
            <div className="mt-4 rounded-xl bg-brand-50 p-4 dark:bg-brand-800">
              <p>Starting package <strong>{pkr(vendor.startingPricePkr)}</strong></p>
              <p>Token to lock date (20%) <strong>{pkr(token)}</strong></p>
              <p className="text-sm text-muted">Balance due before event · digital contract issued on token payment</p>
            </div>
            <Link className="btn mt-4 w-full" href={`/book/${vendor.slug}${sp.date ? `?date=${sp.date}` : ""}`}>Book with token</Link>
            <div className="mt-3"><ChatWithVendorButton vendorId={vendor.id} vendorSlug={vendor.slug} vendorName={vendor.businessName} /></div>
            <p className="mt-2 text-center text-xs text-muted">Ask questions before paying — chat first, token when ready.</p>
          </div>
          <div className="card">
            <h2 className="mb-3 text-xl font-extrabold">Packages</h2>
            <div className="space-y-3">
              {(vendor.packages.length ? vendor.packages
                : [{ id: "start", name: "Starting package", description: "", pricePkr: vendor.startingPricePkr }]).map((p) => (
                <div key={p.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-line p-3">
                  <div><strong>{p.name}</strong>{p.description && <p className="text-sm text-muted">{p.description}</p>}</div>
                  <div className="text-end"><strong className="text-brand-700 dark:text-brand-100">{pkr(p.pricePkr)}</strong>
                    <p className="text-xs text-muted">token {pkr(Math.round(p.pricePkr * 0.2))}</p></div>
                </div>))}
            </div>
          </div>
          <div className="card">
            <h2 className="mb-2 text-xl font-extrabold">Reviews</h2>
            {vendor.reviewList.length > 0 && <p className="text-sm"><strong>AI summary:</strong> {summariseReviews(vendor.reviewList)}</p>}
            <div className="mt-3 space-y-3">
              {vendor.reviewList.map((r) => (
                <blockquote key={r.id} className="rounded-xl border border-line p-3 text-sm">
                  <span aria-label={`${r.rating} stars`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                  <p className="mt-1">{r.body}</p>
                  <footer className="mt-1 text-xs text-muted">{r.author} · verified booking</footer>
                </blockquote>))}
              {!vendor.reviewList.length && <p className="text-sm text-muted">No reviews yet — reviews appear after completed bookings.</p>}
            </div>
          </div>
        </section>
        <AvailabilityCalendarClient slug={vendor.slug} blockedDates={vendor.blockedDates}
          bookedDates={vendor.bookedDates} initialDate={sp.date} />
      </div>
    </div>);
}
