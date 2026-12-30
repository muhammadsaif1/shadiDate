import { BRAND } from "@/lib/brand";
/** Original ShadiDate mark: calendar page + interlocked rings + date dot. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`${BRAND.name} logo`} className="shrink-0">
      <defs>
        <linearGradient id="sd-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#c2255c" /><stop offset="100%" stopColor="#862e4c" />
        </linearGradient>
      </defs>
      <rect x="6" y="10" width="52" height="48" rx="10" fill="url(#sd-g)" />
      <rect x="6" y="10" width="52" height="13" rx="6" fill="#5c1a32" />
      <rect x="16" y="5" width="5" height="12" rx="2.5" fill="#e8a13a" />
      <rect x="43" y="5" width="5" height="12" rx="2.5" fill="#e8a13a" />
      <circle cx="26" cy="40" r="9" fill="none" stroke="#fff" strokeWidth="3.5" />
      <circle cx="39" cy="40" r="9" fill="none" stroke="#f3c969" strokeWidth="3.5" />
      <circle cx="32.5" cy="31" r="3" fill="#f3c969" />
    </svg>
  );
}
export default function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="leading-none">
        <span className="block text-lg font-extrabold tracking-tight text-brand-700 dark:text-brand-100">
          {BRAND.name} <span className="text-sm font-semibold text-gold-600 dark:text-gold-400">{BRAND.suffix}</span>
        </span>
        <span className="hidden text-[11px] font-medium text-muted sm:block">Wedding Vendor Calendar</span>
      </span>
    </span>
  );
}
