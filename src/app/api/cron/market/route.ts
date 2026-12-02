import { NextRequest, NextResponse } from "next/server";
import { refreshMarket } from "@/lib/market-store";

export const dynamic = "force-dynamic";

// Called by the scheduled job in vercel.json. Vercel sends "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const r = await refreshMarket();
  return NextResponse.json(r, { status: r.ok ? 200 : 502 });
}
