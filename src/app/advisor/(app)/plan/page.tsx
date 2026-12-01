import Planner from "@/components/planner/Planner";
import { requireAdvisor } from "@/lib/auth";
import { getLiveConfig } from "@/lib/live-config";

export const dynamic = "force-dynamic";

export default async function MeetingPlan() {
  await requireAdvisor();
  const live = await getLiveConfig();
  return <Planner config={live.config} mode="advisor" />;
}
