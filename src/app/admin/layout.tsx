import { redirect } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { getSessionUser, getUserRoles } from "@/lib/auth-guards";

/**
 * Admin shell with SERVER-side admin check: anyone who is not signed in
 * as an admin is redirected to /login before any admin page renders.
 * (Admin APIs re-check independently via getAdminUser.)
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin");
  const roles = await getUserRoles(user.id);
  if (!roles.includes("admin")) redirect("/login?next=/admin");
  return (
    <div className="md:flex md:items-start md:gap-6">
      <Sidebar role="admin" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
