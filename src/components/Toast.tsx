"use client";
import { createContext, useCallback, useContext, useState } from "react";
export type ToastKind = "success" | "error" | "info";
const Ctx = createContext<{ toast: (msg: string, kind?: ToastKind) => void }>({ toast: () => {} });
export const useToast = () => useContext(Ctx);
const KIND_CLASS: Record<ToastKind, string> = {
  success: "alert-success",
  error: "alert-error",
  info: "alert-info",
};
const KIND_ICON: Record<ToastKind, string> = { success: "✓ ", error: "⚠ ", info: "ℹ " };
export default function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msgs, setMsgs] = useState<{ id: number; text: string; kind: ToastKind }[]>([]);
  // toast(msg) stays valid (defaults to info); pass a kind for status colour.
  const toast = useCallback((text: string, kind: ToastKind = "info") => {
    const id = Date.now() + Math.random();
    setMsgs((m) => [...m.slice(-2), { id, text, kind }]);
    setTimeout(() => setMsgs((m) => m.filter((x) => x.id !== id)), kind === "error" ? 6000 : 4000);
  }, []);
  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" className="no-print pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-full max-w-sm -translate-x-1/2 flex-col items-center gap-2 px-4">
        {msgs.map((m) => (
          <p key={m.id} role={m.kind === "error" ? "alert" : "status"}
            className={`${KIND_CLASS[m.kind]} w-full text-center shadow-soft ring-1 ring-line`}>
            <span aria-hidden="true">{KIND_ICON[m.kind]}</span>{m.text}
          </p>
        ))}
      </div>
    </Ctx.Provider>
  );
}
