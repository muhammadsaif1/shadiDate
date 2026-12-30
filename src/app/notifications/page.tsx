"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";

interface Note { id: string; kind: string; title: string; body_ur?: string; read_at?: string | null; created_at?: string }

/** Notifications centre — database only, the signed-in user's own rows.
 *  Signed-out or unconfigured shows a sign-in empty state. */
export default function NotificationsPage() {
  const { toast } = useToast(); const { lang } = useLang(); const ur = lang === "ur";
  const [notes, setNotes] = useState<Note[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "signed-out" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/notifications")
      .then(async (r) => {
        if (cancelled) return;
        const d = await r.json().catch(() => null);
        if (r.status === 401 || d?.live === false || d?.authenticated === false) {
          setState("signed-out"); return;
        }
        if (!r.ok || !d) { setState("error"); return; }
        setNotes(d.notifications ?? []);
        setState("ready");
      })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, []);

  async function markAll() {
    const prev = notes;
    setNotes(notes.map((n) => ({ ...n, read_at: new Date().toISOString() })));
    try {
      const res = await fetch("/api/notifications", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) });
      if (!res.ok) throw new Error();
      toast(ur ? "سب پڑھے ہوئے نشان زد" : "All marked as read", "success");
    } catch {
      setNotes(prev);
      toast(ur ? "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں" : "Could not save — please try again", "error");
    }
  }

  const unread = notes.filter((n) => !n.read_at).length;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">{ur ? "اطلاعات" : "Notifications"}
          {unread > 0 && <span className="badge-error ms-2 align-middle">{unread} {ur ? "نئی" : "new"}</span>}
        </h1>
        {state === "ready" && unread > 0 &&
          <button type="button" className="btn-ghost" onClick={markAll}>{ur ? "سب پڑھا ہوا کریں" : "Mark all read"}</button>}
      </div>
      {state === "loading" && <div className="skeleton h-40" aria-busy="true" aria-label="Loading notifications" />}
      {state === "signed-out" && (
        <div className="card text-center">
          <p className="font-bold">{ur ? "اطلاعات دیکھنے کے لیے لاگ ان کریں" : "Login to see your notifications"}</p>
          <p className="mt-1 text-sm text-muted">{ur
            ? "بکنگ، ادائیگی اور یاد دہانی کی اطلاعات آپ کے اکاؤنٹ میں آتی ہیں۔"
            : "Booking, payment and reminder updates are saved to your account."}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-3">
            <Link className="btn" href="/login">{ur ? "لاگ ان" : "Login"}</Link>
            <Link className="btn-ghost" href="/register">{ur ? "اکاؤنٹ بنائیں" : "Create account"}</Link>
          </div>
        </div>)}
      {state === "error" && (
        <p className="alert-error">Your notifications could not be loaded right now. Please try again shortly.</p>)}
      {state === "ready" && !notes.length && (
        <div className="card text-center">
          <p className="font-bold">{ur ? "ابھی کوئی اطلاع نہیں" : "No notifications yet"}</p>
          <p className="mt-1 text-sm text-muted">{ur ? "بکنگ کریں تو اطلاعات یہاں آئیں گی۔" : "Booking, payment and reminder updates will appear here."}</p>
          <Link className="btn mt-3" href="/vendors">{ur ? "وینڈرز دیکھیں" : "Find vendors"}</Link>
        </div>)}
      <ul className="space-y-2">
        {notes.map((n) => (
          <li key={n.id} className={`card !p-4 ${n.read_at ? "opacity-70" : ""}`}>
            <p className="break-words font-semibold">{ur && n.body_ur ? n.body_ur : n.title}</p>
            <p className="mt-1 text-xs text-muted">{n.kind.replaceAll("_", " ")}
              {n.created_at ? ` · ${new Date(n.created_at).toLocaleString()}` : ""}
              {!n.read_at && <span className="badge-info ms-2">{ur ? "نیا" : "New"}</span>}</p>
          </li>))}
      </ul>
    </div>
  );
}
