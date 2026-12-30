"use client";

import { DemoBadge, TestPeriodBadge, Wordmark } from "@/components/ui";
import { useReport } from "@/report/ReportContext";
import { updatedLabel } from "@/report/view";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

const TABS = [
  { href: "/report", label: "Overview" },
  { href: "/report/plan", label: "Your plan" },
  { href: "/report/regions", label: "Muscle regions" },
] as const;

function ReportTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Report" className="order-3 w-full md:order-2 md:w-auto">
      <ul className="flex md:gap-6">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <li key={tab.href} className="flex-1 md:flex-none">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-12 items-center justify-center whitespace-nowrap text-[15px] font-medium transition-colors md:min-h-16 ${
                  active ? "text-ink" : "text-ink-3 hover:text-ink"
                }`}
              >
                {tab.label}
                {active ? <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-ink" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function ReportShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const report = useReport();
  const needsPhotosStep = report.status === "ready" && !report.data.physique;

  useEffect(() => {
    if (report.status === "no-hevy") router.replace("/connect");
    else if (needsPhotosStep) router.replace("/photos");
  }, [report.status, needsPhotosStep, router]);

  const hevy = report.status === "ready" ? report.data.hevy : null;
  const updated = updatedLabel(hevy?.importedAt);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      {/* On phones the wordmark row scrolls away and only the tabs stay. */}
      <header className="sticky -top-12 z-20 border-b border-line bg-bg md:top-0">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-x-10 px-5 md:flex-nowrap md:px-8">
          <div className="order-1 flex h-12 items-center gap-3 md:h-16">
            <Wordmark />
            {hevy?.demo ? <DemoBadge /> : null}
            {hevy?.testPeriod ? <TestPeriodBadge period={hevy.testPeriod} /> : null}
          </div>
          <ReportTabs />
          <p
            className={`order-2 text-right text-[14px] leading-[22px] text-ink-3 md:order-3 md:ml-auto ${
              hevy?.testPeriod || hevy?.demo ? "hidden sm:block" : ""
            }`}
          >
            {hevy?.demo
              ? "Example routines, no workout history"
              : hevy
                ? `${hevy.workoutCount} workout${hevy.workoutCount === 1 ? "" : "s"}${updated ? ` · ${updated}` : ""}`
                : null}
          </p>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1120px] flex-1 px-5 pb-24 pt-8 md:px-8 md:pt-12">
        {report.status === "ready" && !needsPhotosStep ? (
          children
        ) : (
          <p className="text-ink-2" role="status">
            Loading your report…
          </p>
        )}
      </main>
    </div>
  );
}
