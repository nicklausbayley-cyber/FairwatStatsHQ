"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { UserRole } from "../../lib/auth/get-current-team";
import type { TeamBranding } from "../../lib/team/branding";
import { SiteHeader } from "./site-header";
import { CourseDraftProvider } from "../courses/course-draft-context";

type ShellUser = {
  name: string;
  email: string;
  role: UserRole | "platform";
  selectedTeamId?: string | null;
  teamChoices?: Array<{ id: string; name: string; role: "admin" | "coach" }>;
  playerProfileHref: string | null;
  isPlatformAdmin: boolean;
  isSupportAdmin: boolean;
  isPreviewEnvironment: boolean;
};

const publicAuthPaths = [
  "/login",
  "/forgot-password",
  "/reset-password",
  "/account-setup"
];

export function SiteShellFrame({
  children,
  branding,
  user,
  courseDraftScope = null
}: {
  children: ReactNode;
  branding: TeamBranding | null;
  user: ShellUser | null;
  courseDraftScope?: string | null;
}) {
  const pathname = usePathname();

  const isPublicAuthPage = publicAuthPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );

  if (isPublicAuthPage || !user) {
    return <>{children}</>;
  }

  const frame = (
    <div className="min-h-screen print:min-h-0">
      <SiteHeader branding={branding} user={user} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10 print:max-w-none print:px-0 print:py-0">
        {children}
      </main>
    </div>
  );
  return courseDraftScope ? <CourseDraftProvider key={courseDraftScope}>{frame}</CourseDraftProvider> : frame;
}
