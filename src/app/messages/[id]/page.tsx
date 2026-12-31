"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { mapApiError } from "@/lib/i18n";

interface ChatMessage {
  id: string; mine: boolean; body: string; kind: string; createdAt: string;
  photoUrl: string | null; photoGone?: boolean; expiresAt?: string | null;
}
interface ConvMeta { id: string; status: string; vendorName: string;
  vendorSlug: string | null; otherPartyName: string }
const fmtTime = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(lang === "ur" ? "ur-PK" : [], {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const [conv, setConv] = useState<ConvMeta | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/chat/conversations/${id}/messages`);
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { router.push(`/login?next=/messages/${id}`); return; }
      if (!r.ok) { setError(d.error ? mapApiError(lang, d.error) : t("loadConvFailed")); return; }
      setError(""); setConv(d.conversation); setMessages(d.messages ?? []);
    } catch { setError(t("loadConvConn")); }
  }, [id, router, lang, t]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000); // poll for new messages
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages?.length]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pickPhoto(f: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    if (f && f.size > 5 * 1024 * 1024) {
      toast(t("photoTooLarge"), "error"); setPhoto(null); setPreview(""); return;
    }
    setPhoto(f); setPreview(f ? URL.createObjectURL(f) : "");
  }

  async function send() {
    if (sending || (!draft.trim() && !photo)) return;
    setSending(true);
    try {
      let res: Response;
      if (photo) {
        const form = new FormData();
        form.append("file", photo);
        if (draft.trim()) form.append("body", draft.trim());
        res = await fetch(`/api/chat/conversations/${id}/photo`,
          { method: "POST", body: form });
      } else {
        res = await fetch(`/api/chat/conversations/${id}/messages`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: draft.trim() }),
        });
      }
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.error ? mapApiError(lang, d.error) : t("messageNotSent"), "error"); return; }
      setDraft(""); pickPhoto(null);
      if (fileRef.current) fileRef.current.value = "";
      if (d.message) setMessages((m) => [...(m ?? []), d.message]);
      load();
    } catch { toast(t("messageNotSentConn"), "error"); }
    finally { setSending(false); }
  }

  async function closeConversation() {
    setClosing(true);
    try {
      const res = await fetch(`/api/chat/conversations/${id}/close`,
        { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.error ? mapApiError(lang, d.error) : t("closeConvFailed"), "error"); return; }
      toast(t("convClosedToast"), "success");
      setConfirmClose(false); load();
    } catch { toast(t("closeConvFailed"), "error"); }
    finally { setClosing(false); }
  }

  const closed = conv?.status === "closed";
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/messages" className="text-sm font-bold text-brand-700">
{t("allMessages")}</Link>
          <h1 className="text-2xl font-extrabold">
            {conv?.otherPartyName ?? t("conversation")}</h1>
          {conv?.vendorSlug && (
            <Link className="text-sm text-muted underline"
              href={`/vendors/${conv.vendorSlug}`}>{t("viewVendorProfile")}</Link>)}
        </div>
        {conv && !closed && (
          <button type="button" className="btn-ghost"
            onClick={() => setConfirmClose(true)}>{t("closeConversation")}</button>)}
        {closed && <span className="chip">{t("closed")}</span>}
      </div>

      <p className="alert-info rounded-lg border border-line bg-raised px-3 py-2 text-xs text-muted">
{t("chatPrivacyNote")}
      </p>
      {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}

      <section aria-label={t("messagesAria")} aria-live="polite"
        className="card min-h-[40vh] space-y-3">
        {messages === null && !error && <div className="skeleton h-40" />}
        {messages !== null && messages.length === 0 && (
<p className="text-sm text-muted">{t("noMessagesYet")}</p>)}
        {(messages ?? []).map((m) => (
          <div key={m.id}
            className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm sm:max-w-[70%] ${
              m.mine ? "bg-brand-600 text-white"
                : "bg-brand-100 text-body dark:bg-brand-800 dark:text-brand-100"}`}>
              {m.kind === "photo" && (m.photoUrl
                ? // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.photoUrl} alt={t("tempPhotoAlt")}
                    className="mb-1 max-h-72 w-full rounded-xl object-cover" />
                : <p className="mb-1 italic opacity-80">
{t("photoDeleted")}</p>)}
              {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
              <p className={`mt-1 text-[11px] ${m.mine ? "text-white/80" : "text-muted"}`}>
                {fmtTime(m.createdAt, lang)}
                {m.kind === "photo" && m.photoUrl && m.expiresAt
                  ? ` · ${t("photoDeletes", { time: fmtTime(m.expiresAt, lang) })}` : ""}
              </p>
            </div>
          </div>))}
        <div ref={bottomRef} />
      </section>

      {closed ? (
<p className="card text-sm text-muted">{t("convClosedBody")}</p>
      ) : (
        <div className="card space-y-2 !p-3">
          {preview && (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt={t("photoToSendAlt")}
                className="h-16 w-16 rounded-xl object-cover" />
<p className="text-xs text-muted">{t("tempPhotoNote")}</p>
              <button type="button" className="btn-ghost px-3 py-1.5"
                onClick={() => pickPhoto(null)}>{t("remove")}</button>
            </div>)}
          <div className="flex items-end gap-2">
            <label className="btn-ghost shrink-0 cursor-pointer px-3"
              aria-label={t("attachPhoto")}>
              📷
              <input ref={fileRef} type="file" className="hidden"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => pickPhoto(e.target.files?.[0] ?? null)} />
            </label>
            <textarea value={draft} rows={2} maxLength={2000}
              aria-label={t("messageLabel")}
              placeholder={t("messagePh")}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
              }} />
            <button type="button" className="btn shrink-0" onClick={send}
              disabled={sending || (!draft.trim() && !photo)}>
              {sending ? t("sending") : t("send")}</button>
          </div>
        </div>)}
      <ConfirmDialog open={confirmClose} danger loading={closing}
        title={t("closeConvTitle")}
        message={t("closeConvMessage")}
        confirmLabel={t("closeDeletePhotos")}
        onConfirm={closeConversation} onClose={() => setConfirmClose(false)} />
    </div>
  );
}
