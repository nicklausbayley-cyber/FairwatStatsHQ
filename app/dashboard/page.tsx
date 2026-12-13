import Link from "next/link";
import { offseasonPreviewEnabled } from "../../lib/offseason/server";
import { secondaryButtonClassName } from "../../components/ui/primitives";
import { DashboardOverview } from "../../components/dashboard/dashboard-overview";
import { requireTeamStaff } from "../../lib/auth/get-current-team";
import { getDashboardData } from "../../lib/dashboard/dashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const currentTeam = await requireTeamStaff();
  const dashboardData = await getDashboardData(currentTeam);

  return <div className="space-y-4">{offseasonPreviewEnabled(currentTeam.team.id)?<nav aria-label="Dashboard views" className="flex flex-wrap gap-2"><span aria-current="page" className="rounded-md bg-green-800 px-4 py-2 text-sm font-semibold text-white">Team Season</span><Link className={secondaryButtonClassName} href="/off-season">Off-Season Development</Link></nav>:null}<DashboardOverview dashboardData={dashboardData} /></div>;
}
