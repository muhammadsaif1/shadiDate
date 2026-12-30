import Sidebar from "@/components/Sidebar";

/** Vendor area shell. Page/API guards handle auth; layout stays light. */
export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:flex md:items-start md:gap-6">
      <Sidebar role="vendor" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
