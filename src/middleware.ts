import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
const PROTECTED = ["/dashboard","/vendor","/admin","/verify-nic","/book","/messages","/disputes","/settings"];

/**
 * Nonce-based CSP (Phase 4): production script-src has NO 'unsafe-inline' —
 * Next.js reads the nonce from this header and stamps its runtime scripts,
 * and the layout stamps the theme-bootstrap script with the same nonce.
 * Trade-off (documented in README): nonce CSP makes pages dynamically
 * rendered; HTML is still server-rendered fast, static assets stay CDN-cached.
 * style-src keeps 'unsafe-inline' because React/framer-motion set inline
 * style attributes, which nonces cannot cover.
 */
export function contentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    isDev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com https://*.supabase.co",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.cloudinary.com",
    "font-src 'self' data:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'", "base-uri 'self'",
    "form-action 'self'", "object-src 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response; // unconfigured: public pages render empty states; APIs return 503
  const supabase = createServerClient(url, key, { cookies: {
    getAll: () => request.cookies.getAll(),
    setAll: (list: {name:string;value:string;options:CookieOptions}[]) =>
      list.forEach(({name,value,options})=>response.cookies.set(name,value,options)),
  }});
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && PROTECTED.some(p=>request.nextUrl.pathname.startsWith(p))) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname);
    const redirect = NextResponse.redirect(login);
    redirect.headers.set("Content-Security-Policy", csp);
    return redirect;
  }
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"] };
