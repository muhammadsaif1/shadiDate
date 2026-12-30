"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

interface ConversationItem {
  id: string; status: string; vendorName: string; otherPartyName: string;
  unread: number; lastMessageAt: string | null;
  lastMessage: { preview: string; createdAt: string; mine: boolean } | null;
}
const fmt = (iso: string | null) => iso
  ? new Date(iso).toLocaleString([], { day: "numeric", month: "short",
      hour: "numeric", minute: "2-digit" }) : "";

export default function MessagesPage() {
  const [items, setItems] = useState<ConversationItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/chat/conversations")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!alive) return;
        if (!r.ok) { setError(d.error ?? "Could not load messages"); return; }
        setError(""); setItems(d.conversations ?? []);
      })
      .catch(() => { if (alive) setError("Could not load messages — check your connection"); });
    load();
    const t = setInterval(load, 15000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-3xl font-extrabold">Messages</h1>
      <p className="text-sm text-muted">
        Chat with vendors before booking. Photos in chat are temporary —
        they are deleted after 24 hours or when a conversation is closed.
      </p>
      {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      {items === null && !error && (
        <div className="space-y-2" aria-label="Loading messages">
          {[1, 2, 3].map((i) => <div key={i} className="skeleton h-20" />)}
        </div>)}
      {items !== null && items.length === 0 && (
        <div className="card text-sm text-muted">
          No conversations yet.{" "}
          <Link className="font-bold text-brand-700" href="/vendors">
            Find a vendor and tap “Chat with vendor” →</Link>
        </div>)}
      <ul className="space-y-2">
        {(items ?? []).map((c) => (
          <li key={c.id}>
            <Link href={`/messages/${c.id}`}
              className="card flex items-center justify-between gap-3 !p-4">
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="truncate">{c.otherPartyName}</strong>
                  {c.status === "closed" && <span className="chip">Closed</span>}
                  {c.unread > 0 && (
                    <span className="chip" aria-label={`${c.unread} unread`}>
                      {c.unread} new</span>)}
                </span>
                <span className="block truncate text-sm text-muted">
                  {c.lastMessage
                    ? `${c.lastMessage.mine ? "You: " : ""}${c.lastMessage.preview}`
                    : "No messages yet — say Assalamualaikum!"}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted">
                {fmt(c.lastMessage?.createdAt ?? c.lastMessageAt)}</span>
            </Link>
          </li>))}
      </ul>
    </div>
  );
}
