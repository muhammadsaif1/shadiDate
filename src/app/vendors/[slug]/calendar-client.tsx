"use client";
import Link from "next/link";
import { useState } from "react";
import AvailabilityCalendar from "@/components/AvailabilityCalendar";
export default function AvailabilityCalendarClient({ slug, blockedDates, bookedDates, initialDate }:
  { slug: string; blockedDates: string[]; bookedDates: string[]; initialDate?: string }) {
  const [date, setDate] = useState(initialDate);
  return (
    <div className="space-y-3">
      <AvailabilityCalendar blockedDates={blockedDates} bookedDates={bookedDates} selected={date} onSelect={setDate} />
      {date
        ? <Link className="btn w-full" href={`/book/${slug}?date=${date}`}>Book {date} with token</Link>
        : <p className="card text-sm font-semibold">Select a green date to book.</p>}
    </div>);
}
