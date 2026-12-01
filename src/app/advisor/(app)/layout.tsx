import Link from "next/link";
import { requireAdvisor } from "@/lib/auth";
import { logout } from "../actions";
import { NavLinks } from "./nav";

export default async function AdvisorLayout({ children }: { children: React.ReactNode }) {
  const s = await requireAdvisor();
  return (
    <>
      <div className="anav">
        <div className="wrap">
          <Link href="/advisor" className="logo"><img src="/finasset-logo.png" width={520} height={382} alt="Finasset advisor dashboard" /></Link>
          <NavLinks admin={s.role === "ADMIN"} />
          <div className="who"><span>{s.name}</span><form action={logout}><button type="submit">Sign out</button></form></div>
        </div>
      </div>
      {children}
    </>
  );
}
