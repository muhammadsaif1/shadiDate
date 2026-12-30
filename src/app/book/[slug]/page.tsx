import { notFound } from "next/navigation";
import { getVendorBySlug } from "@/lib/vendors-repo";
import BookingForm from "./booking-form";
export const dynamic = "force-dynamic";
export default async function BookPage({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams;
  const { vendor, live } = await getVendorBySlug(slug);
  if (!vendor) notFound();
  const { contactPhone, whatsapp, ...safe } = vendor;
  return <BookingForm vendor={safe} live={live} initialDate={sp.date} />;
}
