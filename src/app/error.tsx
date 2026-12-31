"use client";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useLang();
  return (
    <div className="card mx-auto max-w-lg space-y-3 text-center">
      <h1 className="text-2xl font-extrabold">{t("errorTitle")}</h1>
      <p className="text-sm text-muted">{t("errorBody")}</p>
      <div className="flex justify-center gap-3">
        <button className="btn" onClick={reset}>{t("tryAgain")}</button>
        <Link className="btn-ghost" href="/">{t("goHome")}</Link>
      </div>
    </div>
  );
}
