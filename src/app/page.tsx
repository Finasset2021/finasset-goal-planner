import Planner from "@/components/planner/Planner";
import { getLiveConfig, publicConfig } from "@/lib/live-config";
import { tickerStrip } from "@/lib/market-store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const live = await getLiveConfig();
  const ticker = await tickerStrip(live.config);
  // Clients see categories only; scheme names stay in the advisor dashboard.
  return <Planner config={publicConfig(live.config)} mode="client" ticker={ticker} />;
}
