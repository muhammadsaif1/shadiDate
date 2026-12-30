import Link from "next/link";
export default function NotFound() {
  return (
    <div className="card mx-auto max-w-lg space-y-3 text-center">
      <h1 className="text-2xl font-extrabold">Page not found</h1>
      <p className="text-sm text-muted">This page does not exist or the vendor was removed.</p>
      <Link className="btn" href="/vendors">Find vendors</Link>
    </div>
  );
}
