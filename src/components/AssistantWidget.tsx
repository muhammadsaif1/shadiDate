"use client";
import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useLang } from "./LanguageProvider";
import { mapApiError } from "@/lib/i18n";
interface Msg { role: "user" | "assistant"; text: string }
export default function AssistantWidget() {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState(""); const [busy, setBusy] = useState(false);
  const reduce = useReducedMotion(); const listRef = useRef<HTMLDivElement>(null);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim(); if (!text || busy) return;
    setInput(""); setMsgs((m) => [...m, { role: "user", text }]); setBusy(true);
    try {
      const res = await fetch("/api/ai/assistant", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text, lang }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && !data.answer) data.answer = mapApiError(lang, data.error ?? res.status);
      setMsgs((m) => [...m, { role: "assistant", text: data.answer ?? t("assistantSorry") }]);
    } catch { setMsgs((m) => [...m, { role: "assistant", text: t("assistantNetwork") }]); }
    finally { setBusy(false); setTimeout(() => listRef.current?.scrollTo({ top: 99999 }), 50); }
  }
  return (
    <div className="no-print fixed bottom-4 end-4 z-50">
      <AnimatePresence>
        {open && (
          <motion.div initial={reduce ? false : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }}
            className="card mb-3 flex h-[420px] max-h-[calc(100dvh-7rem)] w-[min(92vw,360px)] flex-col !p-0 overflow-hidden" role="dialog" aria-label={t("assistantAria")}>
            <div className="bg-brand-700 px-4 py-3 font-bold text-white">{t("assistantTitle")}</div>
            <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
              <div className="me-8 rounded-2xl bg-brand-50 p-2.5 dark:bg-brand-800">{t("assistantGreeting")}</div>
              {msgs.map((m, i) => (
                <div key={i} className={m.role === "user" ? "ms-8 rounded-2xl bg-brand-600 p-2.5 text-white" : "me-8 rounded-2xl bg-brand-50 p-2.5 dark:bg-brand-800"}>{m.text}</div>))}
              {busy && <div className="me-8 rounded-2xl bg-brand-50 p-2.5 dark:bg-brand-800">…</div>}
            </div>
            <form onSubmit={send} className="flex gap-2 border-t border-line p-2">
              <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={500}
                placeholder={t("assistantPh")} aria-label={t("messageLabel")} />
              <button className="btn px-3" disabled={busy}>{t("send")}</button>
            </form>
          </motion.div>)}
      </AnimatePresence>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="btn rounded-full px-5 shadow-soft">{open ? t("close") : t("assistantButton")}</button>
    </div>);
}
