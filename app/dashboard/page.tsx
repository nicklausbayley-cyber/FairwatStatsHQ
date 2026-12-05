import { loadCoachInsights } from "../../lib/insights/load";
import { DashboardOverview } from "../../components/dashboard/dashboard-overview";
import { requireTeamStaff } from "../../lib/auth/get-current-team";
import { getDashboardData } from "../../lib/dashboard/dashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const currentTeam = await requireTeamStaff();
  const [dashboardData, insights] = await Promise.all([
    getDashboardData(currentTeam), loadCoachInsights(currentTeam, "all")
  ]);

  return <DashboardOverview dashboardData={dashboardData} shotTendencies={insights.status === "ready" ? insights.report.shotTendencies : undefined} />;
}
