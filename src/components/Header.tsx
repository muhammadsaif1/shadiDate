"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import Logo from "./Logo";
import Avatar from "./Avatar";
import { ThemeToggle } from "./ThemeProvider";
import { LanguageToggle, useLang } from "./LanguageProvider";
import { useShortlist } from "./ShortlistProvider";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

interface Account { name: string; avatarUrl: string | null; role: string | null }

export default function Header() {
  const { t } = useLang(); const { slugs } = useShortlist();
  const pathname = usePathname(); const router = useRouter();
  const [open, setOpen] = useState(false);          // mobile drawer
  const [menuOpen, setMenuOpen] = useState(false);  // account dropdown
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [unread, setUnread] = useState(0);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const menuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // ---- auth session + profile/role + unread messages ---------------------
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    const supabase = createClient();

    async function loadAccount(u: User | null) {
      if (cancelled) return;
      setUser(u); setAuthReady(true);
      if (!u) { setAccount(null); setUnread(0); return; }
      const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
      const fallbackName =
        (typeof meta.full_name === "string" && meta.full_name) ||
        (typeof meta.name === "string" && meta.name) ||
        u.email?.split("@")[0] || "Account";
      try {
        const [{ data: profile }, { data: roleRow }] = await Promise.all([
          supabase.from("profiles").select("full_name,avatar_url").eq("id", u.id).maybeSingle(),
          supabase.from("user_roles").select("role").eq("user_id", u.id).maybeSingle(),
        ]);
        if (cancelled) return;
        setAccount({
          name: profile?.full_name || fallbackName,
          avatarUrl: profile?.avatar_url ||
            (typeof meta.avatar_url === "string" ? meta.avatar_url : null),
          role: roleRow?.role ?? null,
        });
      } catch {
        if (!cancelled) setAccount({ name: fallbackName, avatarUrl: null, role: null });
      }
      // Unread chat messages. The chat tables may not exist yet in some
      // environments — any failure simply means "no badge", never a crash.
      try {
        const { count, error } = await supabase.from("chat_messages")
          .select("id", { count: "exact", head: true })
          .is("read_at", null).neq("sender_id", u.id);
        if (!cancelled) setUnread(error ? 0 : count ?? 0);
      } catch { if (!cancelled) setUnread(0); }
    }

    supabase.auth.getSession()
      .then(({ data }) => loadAccount(data.session?.user ?? null))
      .catch(() => { if (!cancelled) setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void loadAccount(session?.user ?? null);
    });
    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, []);

  // ---- mobile drawer: scroll-lock (with scrollbar compensation) ---------
  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const prevOverflow = body.style.overflow;
    const prevPaddingRight = body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    return () => {
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPaddingRight;
    };
  }, [open]);

  // ---- Escape closes drawer/dropdown; outside click closes dropdown ------
  useEffect(() => {
    if (!open && !menuOpen && !mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); setMenuOpen(false); setMobileMenuOpen(false); }
    };
    const onClick = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node))
        setMenuOpen(false);
      if (mobileMenuOpen && mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node))
        setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open, menuOpen, mobileMenuOpen]);

  // Close menus on route change.
  useEffect(() => { setOpen(false); setMenuOpen(false); setMobileMenuOpen(false); }, [pathname]);

  async function logout() {
    setOpen(false); setMenuOpen(false); setMobileMenuOpen(false);
    if (isSupabaseConfigured) {
      try { await createClient().auth.signOut(); } catch { /* already signed out */ }
    }
    setUser(null); setAccount(null); setUnread(0);
    router.refresh();
  }

  const links = [
    ["/vendors", t("vendors")], ["/plan", t("plan")], ["/planner", t("planner")],
    ["/notifications", t("notifications")],
    ["/compare", `${t("compare")}${slugs.length ? ` (${slugs.length})` : ""}`],
    ["/verify-nic", t("verifyNic")], ["/dashboard", t("dashboard")],
  ] as const;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const linkClass = (href: string) =>
    `inline-flex min-h-[44px] items-center rounded-lg px-2 hover:text-brand-600 dark:hover:text-brand-100 ${
      isActive(href) ? "text-brand-700 underline decoration-gold-500 decoration-2 underline-offset-4 dark:text-brand-100" : ""}`;

  const accountLinks: [string, string][] = [
    ["/dashboard", t("myAccount")],
    ["/dashboard", t("myBookings")],
    ["/messages", t("messages")],
    ["/disputes", t("myDisputes")],
    ["/settings", t("settings")],
    ...(account?.role === "admin" ? [["/admin", t("admin")] as [string, string]] : []),
  ];
  const displayName = account?.name ?? t("account");
  const unreadBadge = unread > 0 && (
    <span className="badge-error ms-2" aria-label={t("unreadMessages", { count: unread })}>
      {unread > 99 ? "99+" : unread}
    </span>
  );

  const avatar = (
    <span className="relative inline-flex shrink-0">
      <Avatar name={displayName} email={user?.email} photoUrl={account?.avatarUrl} size={36} />
      {unread > 0 && (
        <span aria-hidden="true"
          className="absolute -end-1 -top-1 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-error-fg px-1 text-[11px] font-extrabold text-white">
          {unread > 99 ? "99+" : unread}
        </span>)}
    </span>
  );

  return (
    <header className="no-print sticky top-0 z-40 border-b border-line bg-raised/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5">
        <Link href="/" aria-label={t("homeAria")} className="flex min-h-[44px] items-center"><Logo /></Link>
        <nav className="hidden items-center gap-1.5 text-sm font-semibold xl:flex" aria-label={t("mainNav")}>
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={linkClass(href)}
              aria-current={isActive(href) ? "page" : undefined}>{label}</Link>))}
          <LanguageToggle /><ThemeToggle />
          {!authReady
            ? <span aria-hidden="true" className="skeleton h-11 w-36" />
            : user
              ? (
                <div className="relative" ref={menuRef}>
                  <button type="button" aria-haspopup="menu" aria-expanded={menuOpen}
                    onClick={() => setMenuOpen(!menuOpen)}
                    className="flex min-h-[44px] items-center gap-2 rounded-full py-1 pe-3 ps-1 hover:bg-brand-100 dark:hover:bg-brand-800">
                    {avatar}
                    <span className="hidden max-w-[9rem] truncate min-[1440px]:inline">{displayName}</span>
                    <span aria-hidden="true">▾</span>
                  </button>
                  {menuOpen && (
                    <div role="menu" aria-label={t("accountMenu")}
                      className="card absolute end-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] !p-2 shadow-soft">
                      {accountLinks.map(([href, label]) => (
                        <Link key={label} href={href} role="menuitem" onClick={() => setMenuOpen(false)}
                          className="flex min-h-[44px] items-center rounded-lg px-3 py-2 hover:bg-brand-100 dark:hover:bg-brand-800">
                          {label}{href === "/messages" && unreadBadge}
                        </Link>))}
                      <button type="button" role="menuitem" onClick={logout}
                        className="flex min-h-[44px] w-full items-center rounded-lg px-3 py-2 text-start font-semibold text-error-fg hover:bg-error-bg">
                        {t("logout")}
                      </button>
                    </div>)}
                </div>)
              : (
                <>
                  <Link href="/login" className="btn-ghost px-4">{t("login")}</Link>
                  <Link href="/register" className="btn px-4">{t("register")}</Link>
                </>)}
        </nav>
        <div className="flex items-center gap-2 xl:hidden">
          {user && (
            <div className="relative" ref={mobileMenuRef}>
              <button type="button" aria-haspopup="menu" aria-expanded={mobileMenuOpen}
                aria-label={unread ? t("messagesUnread", { count: unread }) : t("accountMenu")}
                onClick={() => { setMobileMenuOpen(!mobileMenuOpen); setOpen(false); }}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full">
                {avatar}
              </button>
              {mobileMenuOpen && (
                <div role="menu" aria-label={t("accountMenu")}
                  className="card absolute end-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] !p-2 shadow-soft">
                  <p className="flex items-center gap-2 px-3 py-2 text-sm">
                    {avatar}<span className="min-w-0 truncate font-bold">{displayName}</span>
                  </p>
                  {accountLinks.map(([href, label]) => (
                    <Link key={label} href={href} role="menuitem"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-[44px] items-center rounded-lg px-3 py-2 font-semibold hover:bg-brand-100 dark:hover:bg-brand-800">
                      {label}{href === "/messages" && unreadBadge}
                    </Link>))}
                  <button type="button" role="menuitem" onClick={logout}
                    className="flex min-h-[44px] w-full items-center rounded-lg px-3 py-2 text-start font-semibold text-error-fg hover:bg-error-bg">
                    {t("logout")}
                  </button>
                </div>)}
            </div>)}
          <ThemeToggle />
          <button type="button" aria-label={open ? t("closeMenu") : t("openMenu")} aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="btn-ghost min-h-[44px] min-w-[44px] px-3">{open ? "✕" : "☰"}</button>
        </div>
      </div>
      {open && (
        <nav aria-label={t("mobileNav")}
          className="max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain border-t border-line px-4 py-3 xl:hidden">
          <div className="grid gap-1 text-base font-semibold">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setOpen(false)}
                aria-current={isActive(href) ? "page" : undefined}
                className={`flex min-h-[44px] items-center rounded-lg px-3 py-2.5 hover:bg-brand-100 dark:hover:bg-brand-800 ${
                  isActive(href) ? "bg-brand-100 text-brand-700 dark:bg-brand-800 dark:text-brand-100" : ""}`}>
                {label}</Link>))}
            {user
              ? (
                <>
                  <p className="mt-2 flex items-center gap-2 px-3 py-1 text-sm text-muted">
                    {avatar}<span className="truncate font-bold text-body">{displayName}</span>
                  </p>
                  {accountLinks.map(([href, label]) => (
                    <Link key={label} href={href} onClick={() => setOpen(false)}
                      className="flex min-h-[44px] items-center rounded-lg px-3 py-2.5 hover:bg-brand-100 dark:hover:bg-brand-800">
                      {label}{href === "/messages" && unreadBadge}
                    </Link>))}
                  <button type="button" onClick={logout}
                    className="btn-ghost mt-2 w-full !border-error-fg text-error-fg">{t("logout")}</button>
                </>)
              : authReady && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Link href="/login" onClick={() => setOpen(false)} className="btn-ghost">{t("login")}</Link>
                  <Link href="/register" onClick={() => setOpen(false)} className="btn">{t("register")}</Link>
                </div>)}
            <div className="mt-2 px-1"><LanguageToggle /></div>
          </div>
        </nav>)}
    </header>);
}
