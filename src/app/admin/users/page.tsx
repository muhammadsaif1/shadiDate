"use client";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { initials } from "@/lib/auth-logic.mjs";

interface UserRow {
  id: string; fullName: string | null; phone: string | null;
  email: string | null; roles: string[]; nicStatus: string; createdAt: string;
}
interface ConfirmState { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }

const NIC_LABEL: Record<string, string> = {
  not_started: "NIC not started", pending: "NIC pending",
  verified: "NIC verified", rejected: "NIC rejected",
};

/** Admin users: search/filter/paginate profiles, grant/revoke roles. */
export default function AdminUsers() {
  const { toast } = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [me, setMe] = useState("");
  const [msg, setMsg] = useState("Loading users…");
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [nicFilter, setNicFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page) });
    if (submittedQuery) params.set("q", submittedQuery);
    if (roleFilter !== "all") params.set("role", roleFilter);
    if (nicFilter !== "all") params.set("nic", nicFilter);
    const res = await fetch(`/api/admin/users?${params}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(d.error ?? "Admin access required."); setUsers([]); return; }
    setUsers(d.users ?? []);
    setTotal(d.total ?? 0);
    setMe(d.me ?? "");
    setMsg(d.users?.length ? "" : "No users match. Registered users will appear here.");
  }, [page, submittedQuery, roleFilter, nicFilter]);
  useEffect(() => { load(); }, [load]);

  async function changeRole(user: UserRow, role: "vendor" | "admin", action: "grant" | "revoke") {
    setBusy(`${user.id}:${role}`);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, role, action }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Role change failed");
      toast(`${role} role ${action === "grant" ? "granted to" : "removed from"} ${user.fullName ?? user.email ?? "user"}`);
      setMsg("");
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Role change failed"); }
    finally { setBusy(null); }
  }

  function askChange(user: UserRow, role: "vendor" | "admin", action: "grant" | "revoke") {
    const who = user.fullName ?? user.email ?? "this user";
    setConfirm({
      title: action === "grant" ? `Grant ${role} role to ${who}?` : `Remove ${role} role from ${who}?`,
      body: role === "admin"
        ? (action === "grant"
          ? "Admins can approve vendors, verify payments and NICs, and manage roles. Only grant this to people you fully trust."
          : "They will immediately lose all admin access.")
        : (action === "grant"
          ? "They will be able to use the vendor desk (NIC verification still applies before listing)."
          : "They will lose vendor-desk access. Existing listings are not deleted."),
      confirmLabel: action === "grant" ? `Grant ${role}` : `Remove ${role}`,
      danger: action === "revoke",
      onConfirm: () => changeRole(user, role, action),
    });
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold">Users</h1>
      <form className="grid gap-3 sm:grid-cols-[1fr_180px_180px_auto]"
        onSubmit={(e) => { e.preventDefault(); setPage(1); setSubmittedQuery(query.trim()); }}>
        <label className="text-sm font-semibold">Search users
          <input type="search" placeholder="Name, phone or email"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">Role
          <select value={roleFilter}
            onChange={(e) => { setPage(1); setRoleFilter(e.target.value); }}>
            <option value="all">All roles</option>
            <option value="customer">Customer</option>
            <option value="vendor">Vendor</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label className="text-sm font-semibold">NIC status
          <select value={nicFilter}
            onChange={(e) => { setPage(1); setNicFilter(e.target.value); }}>
            <option value="all">All NIC statuses</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
            <option value="not_started">Not started</option>
          </select>
        </label>
        <button className="btn self-end">Search</button>
      </form>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}
      <div className="space-y-3">
        {users.map((u) => (
          <div key={u.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 font-extrabold text-white">
                {initials(u.fullName ?? "", u.email ?? "")}
              </span>
              <div className="min-w-0">
                <strong className="block truncate">
                  {u.fullName ?? "Unnamed"}{u.id === me ? " (you)" : ""}
                </strong>
                <span className="block truncate text-sm text-muted">
                  {u.email ?? "email unavailable"}{u.phone ? ` · ${u.phone}` : ""}
                  {" "}· joined {new Date(u.createdAt).toLocaleDateString()}
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {u.roles.map((r) => <span key={r} className="chip">{r}</span>)}
                  <span className="chip">{NIC_LABEL[u.nicStatus] ?? u.nicStatus}</span>
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["vendor", "admin"] as const).map((role) => {
                const has = u.roles.includes(role);
                const ownAdmin = role === "admin" && has && u.id === me;
                return (
                  <button key={role}
                    className={has ? "btn-ghost px-3 py-1.5" : "btn px-3 py-1.5"}
                    disabled={busy === `${u.id}:${role}` || ownAdmin}
                    title={ownAdmin ? "You cannot remove your own admin role" : undefined}
                    onClick={() => askChange(u, role, has ? "revoke" : "grant")}>
                    {has ? `Remove ${role}` : `Make ${role}`}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted">{total} user(s) · page {page} of {totalPages}</span>
          <span className="flex gap-2">
            <button className="btn-ghost px-3 py-1.5" disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
            <button className="btn-ghost px-3 py-1.5" disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</button>
          </span>
        </div>
      )}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true" aria-label={confirm.title}>
          <div className="card w-full max-w-md space-y-4">
            <h2 className="text-xl font-extrabold">{confirm.title}</h2>
            <p className="text-sm text-muted">{confirm.body}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
              <button className={confirm.danger ? "btn bg-red-700 hover:bg-red-800" : "btn"}
                onClick={() => { const fn = confirm.onConfirm; setConfirm(null); fn(); }}>
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
