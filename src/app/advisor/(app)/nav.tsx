"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ admin }: { admin: boolean }) {
  const p = usePathname();
  const links: [string, string][] = [["/advisor", "Clients"], ["/advisor/plan", "New meeting plan"], ["/advisor/team", admin ? "Team" : "My account"]];
  if (admin) links.splice(2, 0, ["/advisor/settings", "Engine settings"]);
  const cur = (h: string) => (h === "/advisor" ? p === h || p.startsWith("/advisor/leads") : p.startsWith(h));
  return (
    <nav aria-label="Advisor">
      {links.map(([h, l]) => <Link key={h} href={h} aria-current={cur(h) ? "page" : undefined}>{l}</Link>)}
    </nav>
  );
}
