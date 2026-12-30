import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Offline", robots: { index: false } };
export default function OfflinePage() {
  return (
    <div className="card mx-auto max-w-lg text-center">
      <p className="text-4xl" aria-hidden="true">📴</p>
      <h1 className="mt-2 text-2xl font-extrabold">You are offline</h1>
      <p className="mt-2 text-muted">
        ShadiDate needs a connection to show live vendor availability and bookings —
        we never show stale dates as if they were free. Reconnect and try again.
      </p>
      <p className="mt-2 text-sm text-muted" dir="rtl" lang="ur">
        انٹرنیٹ منقطع ہے — تاریخوں کی تازہ دستیابی کے لیے دوبارہ منسلک ہوں۔
      </p>
      <Link href="/" className="btn mt-4">Try again</Link>
    </div>);
}
