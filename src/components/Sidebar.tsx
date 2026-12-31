"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useLang } from "./LanguageProvider";
import type { StringKey } from "@/lib/i18n";

export type SidebarRole = "user" | "vendor" | "admin";

interface NavLink { href: string; labelKey: StringKey; icon: string }

const LINKS: Record<SidebarRole, NavLink[]> = {
  user: [
    { href: "/dashboard", labelKey: "dashboard", icon: "grid" },
    { href: "/vendors", labelKey: "exploreVendors", icon: "search" },
    { href: "/dashboard", labelKey: "myBookings", icon: "calendar" },
    { href: "/messages", labelKey: "messages", icon: "chat" },
    { href: "/disputes", labelKey: "myDisputes", icon: "shield" },
    { href: "/planner", labelKey: "planner", icon: "list" },
    { href: "/settings", labelKey: "settings", icon: "gear" },
  ],
  vendor: [
    { href: "/vendor", labelKey: "dashboard", icon: "grid" },
    { href: "/vendor", labelKey: "myPackages", icon: "package" },
    { href: "/vendor/promotions", labelKey: "promotions", icon: "star" },
    { href: "/vendor/bank-accounts", labelKey: "bankAccounts", icon: "wallet" },
    { href: "/vendor/payouts", labelKey: "payouts", icon: "wallet" },
    { href: "/messages", labelKey: "messages", icon: "chat" },
    { href: "/disputes", labelKey: "disputes", icon: "shield" },
    { href: "/settings", labelKey: "profileSettings", icon: "gear" },
  ],
  admin: [
    { href: "/admin", labelKey: "dashboard", icon: "grid" },
    { href: "/admin/users", labelKey: "users", icon: "users" },
    { href: "/admin/vendors", labelKey: "vendors", icon: "store" },
    { href: "/admin/payments", labelKey: "payments", icon: "card" },
    { href: "/admin/payment-accounts", labelKey: "paymentAccounts", icon: "wallet" },
    { href: "/admin/nic-review", labelKey: "nicReview", icon: "id" },
    { href: "/admin/disputes", labelKey: "disputes", icon: "shield" },
    { href: "/admin/analytics", labelKey: "analytics", icon: "chart" },
    { href: "/admin/settings", labelKey: "settings", icon: "gear" },
  ],
};

const ROLE_LABEL_KEY: Record<SidebarRole, StringKey> = {
  user: "roleUser", vendor: "roleVendor", admin: "roleAdmin",
};

/** Simple inline SVG icons (stroke = currentColor, 24×24). */
const PATHS: Record<string, React.ReactNode> = {
  grid: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  chat: <path d="M21 12a8 8 0 0 1-8 8H4l-1 1V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z" />,
  shield: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />,
  list: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M19.1 4.9l-2.2 2.2M7.1 16.9l-2.2 2.2" /></>,
  package: <><path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" /><path d="M4 7l8 4 8-4M12 11v10" /></>,
  star: <path d="m12 3 2.7 5.6 6.1.8-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.8L12 3Z" />,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 15h2" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M16 5.5a3.5 3.5 0 0 1 0 6M21 20c0-2.8-1.8-4.4-4.5-4.8" /></>,
  store: <><path d="M4 7l1.5-4h13L20 7M4 7h16v3a3 3 0 0 1-6 0 3 3 0 0 1-4 0 3 3 0 0 1-6 0V7Z" /><path d="M5 13v8h14v-8M9 21v-5h6v5" /></>,
  card: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  id: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="11" r="2" /><path d="M5.5 17c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14 9h4M14 13h4" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-8M21 20H3" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  collapse: <path d="m14 6-6 6 6 6" />,
  expand: <path d="m10 6 6 6-6 6" />,
};

function Icon({ name }: { name: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0"
      fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name] ?? PATHS.grid}
    </svg>
  );
}

/**
 * Role sidebar: collapsible on desktop (persisted in localStorage),
 * drawer on mobile (overlay, Escape to close, body scroll-lock).
 * Active link = longest matching href; first of any duplicate href wins.
 */
export default function Sidebar({ role }: { role: SidebarRole }) {
  const { t, dir } = useLang();
  const roleLabel = t(ROLE_LABEL_KEY[role]);
  const pathname = usePathname() ?? "";
  const links = LINKS[role];
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try { setCollapsed(localStorage.getItem("sd-sidebar-collapsed") === "1"); } catch { /* private mode */ }
  }, []);
  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      try { localStorage.setItem("sd-sidebar-collapsed", prev ? "0" : "1"); } catch { /* ignore */ }
      return !prev;
    });
  }, []);

  // Close drawer on navigation, Escape, and lock body scroll while open.
  useEffect(() => { setDrawerOpen(false); }, [pathname]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOpen(false); };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  const bestHref = links
    .map((l) => l.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
  const firstBestIndex = links.findIndex((l) => l.href === bestHref);

  const nav = (showLabels: boolean) => (
    <nav aria-label={t("sidebarNavAria", { role: roleLabel })} className="space-y-1">
      {links.map((link, i) => {
        const active = i === firstBestIndex;
        return (
          <Link key={`${link.href}-${link.labelKey}`} href={link.href}
            aria-current={active ? "page" : undefined}
            aria-label={showLabels ? undefined : t(link.labelKey)}
            title={showLabels ? undefined : t(link.labelKey)}
            className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition ${
              showLabels ? "" : "justify-center px-2"
            } ${active
              ? "bg-brand-600 text-white"
              : "text-body hover:bg-brand-100 hover:text-brand-700 dark:hover:bg-brand-800 dark:hover:text-brand-100"}`}>
            <Icon name={link.icon} />
            {showLabels && <span>{t(link.labelKey)}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Mobile bar + drawer */}
      <div className="no-print mb-4 flex items-center justify-between md:hidden">
        <span className="text-sm font-extrabold uppercase tracking-wide text-muted">
          {roleLabel}
        </span>
        <button type="button" className="btn-ghost px-3 py-1.5 text-sm"
          aria-expanded={drawerOpen} aria-label={t("openMenu")}
          onClick={() => setDrawerOpen(true)}>
          <Icon name="menu" /> {t("menu")}
        </button>
      </div>
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden">
          <button type="button" aria-label={t("closeMenu")}
            className="absolute inset-0 h-full w-full bg-black/50"
            onClick={() => setDrawerOpen(false)} />
          <aside className="animate-drawer absolute inset-y-0 start-0 w-72 max-w-[85vw] overflow-y-auto bg-raised p-4 shadow-soft"
            aria-label={`${roleLabel} menu`}>
            <div className="mb-4 flex items-center justify-between">
              <strong>{roleLabel}</strong>
              <button type="button" className="btn-ghost px-2.5 py-1.5"
                aria-label={t("closeMenu")} onClick={() => setDrawerOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            {nav(true)}
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside aria-label={`${roleLabel} sidebar`}
        className={`no-print sticky top-24 hidden shrink-0 self-start rounded-2xl bg-raised p-3 shadow-soft ring-1 ring-line transition-[width] md:block ${
          collapsed ? "w-[76px]" : "w-60"}`}>
        <div className={`mb-3 flex items-center ${collapsed ? "justify-center" : "justify-between px-2"}`}>
          {!collapsed && (
            <span className="text-xs font-extrabold uppercase tracking-wide text-muted">
              {roleLabel}
            </span>
          )}
          <button type="button" onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
            title={collapsed ? t("expandSidebar") : t("collapseSidebar")}
            className="btn-ghost min-h-[40px] px-2 py-1">
            <span className={dir === "rtl" ? "-scale-x-100 inline-flex" : "inline-flex"}><Icon name={collapsed ? "expand" : "collapse"} /></span>
          </button>
        </div>
        {nav(!collapsed)}
      </aside>
    </>
  );
}
