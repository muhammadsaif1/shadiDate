import Sidebar from "@/components/Sidebar";

/** User area shell. Page-level guards handle auth; layout stays light. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:flex md:items-start md:gap-6">
      <Sidebar role="user" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
