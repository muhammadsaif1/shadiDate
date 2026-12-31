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
  // Self-booking ban (Phase 6): if the signed-in user owns this vendor,
  // hide/disable booking with a clear message. Owner id never reaches
  // the client — only the boolean. API + DB trigger enforce it too.
  let isOwnVendor = false;
  if (live) {
    try {
      const { getSessionUser } = await import("@/lib/auth-guards");
      const user = await getSessionUser();
      if (user) {
        const { createAdminClient } = await import("@/lib/supabase/admin");
        const { data } = await createAdminClient().from("vendors")
          .select("owner_id").eq("id", vendor.id).maybeSingle();
        isOwnVendor = data?.owner_id === user.id;
      }
    } catch { /* booking API still enforces the ban */ }
  }
  return <BookingForm vendor={safe} live={live} initialDate={sp.date}
    isOwnVendor={isOwnVendor} />;
}
