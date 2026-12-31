"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { useLang } from "@/components/LanguageProvider";
import { mapApiError } from "@/lib/i18n";

interface ConversationItem {
  id: string; status: string; vendorName: string; otherPartyName: string;
  unread: number; lastMessageAt: string | null;
  lastMessage: { preview: string; createdAt: string; mine: boolean } | null;
}
const fmt = (iso: string | null, lang: string) => iso
  ? new Date(iso).toLocaleString(lang === "ur" ? "ur-PK" : [], { day: "numeric", month: "short",
      hour: "numeric", minute: "2-digit" }) : "";

export default function MessagesPage() {
  const { t, lang } = useLang();
  const [items, setItems] = useState<ConversationItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/chat/conversations")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!alive) return;
        if (!r.ok) { setError(d.error ? mapApiError(lang, d.error) : t("loadMessagesFailed")); return; }
        setError(""); setItems(d.conversations ?? []);
      })
      .catch(() => { if (alive) setError(t("loadMessagesConn")); });
    load();
    const timer = setInterval(load, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, [lang, t]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-3xl font-extrabold">{t("messages")}</h1>
      <p className="text-sm text-muted">
{t("messagesSub")}
      </p>
      {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      {items === null && !error && (
        <div className="space-y-2" aria-label={t("loadingMessages")}>
          {[1, 2, 3].map((i) => <div key={i} className="skeleton h-20" />)}
        </div>)}
      {items !== null && items.length === 0 && (
        <div className="card text-sm text-muted">
{t("noConversations")}<Link className="font-bold text-brand-700 dark:text-brand-100" href="/vendors">{t("findVendorChat")}</Link>
        </div>)}
      <ul className="space-y-2">
        {(items ?? []).map((c) => (
          <li key={c.id}>
            <Link href={`/messages/${c.id}`}
              className="card flex items-center gap-3 !p-4">
              <Avatar name={c.otherPartyName} size={44} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="truncate">{c.otherPartyName}</strong>
                  {c.status === "closed" && <span className="chip">{t("closed")}</span>}
                  {c.unread > 0 && (
                    <span className="chip" aria-label={t("unreadMessages", { count: c.unread })}>
                      {t("unreadNew", { count: c.unread })}</span>)}
                </span>
                <span className="block truncate text-sm text-muted">
                  {c.lastMessage
                    ? `${c.lastMessage.mine ? t("youPrefix") : ""}${c.lastMessage.preview}`
                    : t("noMessagesSalam")}
                </span>
              </span>
              <span className="ms-auto shrink-0 text-xs text-muted">
                {fmt(c.lastMessage?.createdAt ?? c.lastMessageAt, lang)}</span>
            </Link>
          </li>))}
      </ul>
    </div>
  );
}
