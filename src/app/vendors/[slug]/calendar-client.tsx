"use client";
import Link from "next/link";
import { useState } from "react";
import AvailabilityCalendar from "@/components/AvailabilityCalendar";
import { useLang } from "@/components/LanguageProvider";
export default function AvailabilityCalendarClient({ slug, blockedDates, bookedDates, initialDate }:
  { slug: string; blockedDates: string[]; bookedDates: string[]; initialDate?: string }) {
  const { t } = useLang();
  const [date, setDate] = useState(initialDate);
  return (
    <div className="space-y-3">
      <AvailabilityCalendar blockedDates={blockedDates} bookedDates={bookedDates} selected={date} onSelect={setDate} />
      {date
        ? <Link className="btn w-full" href={`/book/${slug}?date=${date}`}>{t("bookDateToken", { date })}</Link>
        : <p className="card text-sm font-semibold">{t("selectGreenDate")}</p>}
    </div>);
}
