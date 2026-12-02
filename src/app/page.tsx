import { after } from "next/server";
import Planner from "@/components/planner/Planner";
import { getLiveConfig, publicConfig } from "@/lib/live-config";
import { marketRefreshDue, refreshMarket, tickerStrip } from "@/lib/market-store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const live = await getLiveConfig();
  const ticker = await tickerStrip(live.config);
  // Refresh index levels after the response is sent, so visitors never wait for NSE.
  if (await marketRefreshDue().catch(() => false)) after(() => refreshMarket().catch(() => undefined));
  // Clients see categories only; scheme names stay in the advisor dashboard.
  return <Planner config={publicConfig(live.config)} mode="client" ticker={ticker} />;
}
