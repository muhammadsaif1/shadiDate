"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card mx-auto max-w-lg space-y-3 text-center">
      <h1 className="text-2xl font-extrabold">Something went wrong</h1>
      <p className="text-sm text-muted">Please try again. If it keeps happening, contact support with the page name — never share your NIC or password.</p>
      <div className="flex justify-center gap-3">
        <button className="btn" onClick={reset}>Try again</button>
        <Link className="btn-ghost" href="/">Go home</Link>
      </div>
    </div>
  );
}
