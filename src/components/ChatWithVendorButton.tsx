"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { mapApiError } from "@/lib/i18n";

/**
 * "Chat with vendor" entry point for vendor profile pages (mounted by the
 * coordinator). Creates/reopens the conversation, then routes to it.
 */
export default function ChatWithVendorButton({
  vendorId, vendorSlug, vendorName, className = "btn-ghost",
}: {
  vendorId?: string; vendorSlug?: string; vendorName?: string; className?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const [loading, setLoading] = useState(false);
  async function start() {
    if (loading) return;
    setLoading(true);
    try {
      const res = await fetch("/api/chat/conversations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendorId, vendorSlug }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 401) {
        router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
        return;
      }
      if (!res.ok || !d.conversationId) {
        toast(d.error ? mapApiError(lang, d.error) : t("chatStartFailed"), "error");
        return;
      }
      router.push(`/messages/${d.conversationId}`);
    } catch { toast(t("chatStartConn"), "error"); }
    finally { setLoading(false); }
  }
  return (
    <button type="button" className={className} onClick={start} disabled={loading}
      aria-label={vendorName ? t("chatWithName", { name: vendorName }) : t("chatWithVendor")}>
      {loading ? t("openingChat") : t("chatWithVendor")}
    </button>
  );
}
