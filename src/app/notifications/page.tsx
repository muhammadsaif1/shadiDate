"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";

interface Note { id: string; kind: string; title: string; body_ur?: string; read_at?: string | null; created_at?: string }

/** Notifications centre — database only, the signed-in user's own rows.
 *  Signed-out or unconfigured shows a sign-in empty state. */
export default function NotificationsPage() {
  const { toast } = useToast(); const { t, lang } = useLang();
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
      toast(t("allMarkedRead"), "success");
    } catch {
      setNotes(prev);
      toast(t("saveRetry"), "error");
    }
  }

  const unread = notes.filter((n) => !n.read_at).length;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">{t("notifications")}
          {unread > 0 && <span className="badge-error ms-2 align-middle">{t("notifNewCount", { count: unread })}</span>}
        </h1>
        {state === "ready" && unread > 0 &&
          <button type="button" className="btn-ghost" onClick={markAll}>{t("markAllRead")}</button>}
      </div>
      {state === "loading" && <div className="skeleton h-40" aria-busy="true" aria-label={t("loadingNotifications")} />}
      {state === "signed-out" && (
        <div className="card text-center">
          <p className="font-bold">{t("loginNotifications")}</p>
          <p className="mt-1 text-sm text-muted">{t("notifLoginBody")}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-3">
            <Link className="btn" href="/login">{t("login")}</Link>
            <Link className="btn-ghost" href="/register">{t("createAccount")}</Link>
          </div>
        </div>)}
      {state === "error" && (
        <p className="alert-error">{t("notifLoadFailed")}</p>)}
      {state === "ready" && !notes.length && (
        <div className="card text-center">
          <p className="font-bold">{t("noNotifications")}</p>
          <p className="mt-1 text-sm text-muted">{t("notifEmptyBody")}</p>
          <Link className="btn mt-3" href="/vendors">{t("findVendors")}</Link>
        </div>)}
      <ul className="space-y-2">
        {notes.map((n) => (
          <li key={n.id} className={`card !p-4 ${n.read_at ? "opacity-70" : ""}`}>
            <p className="break-words font-semibold">{lang === "ur" && n.body_ur ? n.body_ur : n.title}</p>
            <p className="mt-1 text-xs text-muted">{n.kind.replaceAll("_", " ")}
              {n.created_at ? ` · ${new Date(n.created_at).toLocaleString(lang === "ur" ? "ur-PK" : undefined)}` : ""}
              {!n.read_at && <span className="badge-info ms-2">{t("newBadge")}</span>}</p>
          </li>))}
      </ul>
    </div>
  );
}
