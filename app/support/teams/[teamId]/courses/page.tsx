import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSupportAdmin } from "../../../../../lib/auth/support-admin";
import { isUuid } from "../../../../../lib/support/course-input";
import { SupportCourseEditor } from "./support-course-editor";
import {getSupportLibraryInventory,supportLibraryEnabled} from "../../../../../lib/support/course-library";
import {courseLibraryFixturesEnabled} from "../../../../../lib/course-library/server";
import {CourseLibraryBrowser} from "../../../../../components/courses/course-library-browser";
import {TeamLibraryList} from "../../../../../components/courses/team-library-list";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ teamId: string }>;
};

export default async function SupportTeamCoursesPage({ params }: PageProps) {
  const access=await requireSupportAdmin();
  const { teamId } = await params;
  if (!isUuid(teamId)) notFound();

  const previewReadOnly = process.env.VERCEL_ENV !== "production";
  const libraryEnabled=supportLibraryEnabled(teamId);
  const {inventory,status}=libraryEnabled?await getSupportLibraryInventory(access.user.id,teamId):{inventory:null,status:403};
  if(status===404)notFound();
  const supportTarget=inventory?{id:teamId,name:inventory.teamName}:undefined;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link href="/support" className="font-semibold text-emerald-800 hover:underline">Support Center</Link>
        <span className="text-slate-400">/</span>
        <Link href={"/support/teams/" + teamId} className="font-semibold text-emerald-800 hover:underline">Team Dashboard</Link>
        <span className="text-slate-400">/</span>
        <span className="font-semibold text-slate-700">Courses</span>
      </div>
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Internal support · Course setup</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-950">Manage Team Courses</h1>
        <p className="mt-2 text-sm text-slate-600">
          Inspect course details, configure 9- or 18-hole layouts, and maintain par, handicap, and yardage.
        </p>
      </div>
      {previewReadOnly ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Manual course editor is read-only outside production.</strong> You can inspect course setup and validate edits locally.
          Authorized course saves will be enabled only in the production Support Center after release.
        </div>
      ) : null}
      {supportTarget&&inventory?<section className="space-y-4" aria-label="Support universal course library">
        <div className="rounded-lg border border-green-200 bg-green-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-green-800">Support course setup</p>
          <h2 className="mt-1 text-xl font-bold">Universal Course Library</h2>
          <p className="mt-1 text-sm">Managing courses for <strong>{supportTarget.name}</strong>. Save all rated tees for this team, or link a saved course to an existing manual course. Every change is audited.</p>
          {previewReadOnly?<p className="mt-2 text-xs">Disposable fictional test database only; no live course requests or customer writes.</p>:null}
        </div>
        <CourseLibraryBrowser key={teamId} fixtureMode={courseLibraryFixturesEnabled()} storageMode productionMode={!previewReadOnly} savedCourses={inventory.rows} favoriteTeamId={teamId} supportTarget={supportTarget}/>
        <TeamLibraryList rows={inventory.rows} manualCourses={inventory.manualCourses} teamId={teamId} supportTarget={supportTarget} error={null}/>
      </section>:<p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">{libraryEnabled?"Support course library is temporarily unavailable or your account is not authorized.":"The shared course library is not enabled for this team or environment."} Existing manual course setup remains available.</p>}
      <h2 className="text-xl font-bold">Manual course setup</h2>
      <SupportCourseEditor key={teamId} teamId={teamId} previewReadOnly={previewReadOnly} />
    </section>
  );
}
