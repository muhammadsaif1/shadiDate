import Link from "next/link";
import PaymentPanel from "../../payment-panel";

export const dynamic = "force-dynamic";

/**
 * Standalone payment stage for an existing booking (e.g. returning from
 * the dashboard). The API reveals the vendor's bank account only to that
 * booking's customer and only for the token amount due.
 */
export default async function BookingPaymentPage(
  { params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Token payment</h1>
        <Link className="btn-ghost" href="/dashboard">← My bookings</Link>
      </div>
      <PaymentPanel bookingId={bookingId} />
    </div>);
}
