"use client";
import dynamic from "next/dynamic";
/** Assistant is heavy + non-critical: lazy-load after first paint so it
 *  never blocks vendor search on low-end phones. */
const AssistantWidget = dynamic(() => import("./AssistantWidget"), { ssr: false });
export default function AssistantLazy() { return <AssistantWidget />; }
