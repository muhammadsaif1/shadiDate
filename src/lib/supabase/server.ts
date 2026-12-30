import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseUrl, supabaseAnonKey } from "@/lib/env";
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list: {name:string;value:string;options:CookieOptions}[]) => { try { list.forEach(({name,value,options})=>cookieStore.set(name,value,options)); } catch {} },
    },
  });
}
