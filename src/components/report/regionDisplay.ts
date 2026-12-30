import type { StatusTone } from "@/components/ui";
import type { RegionStatus, RegionView } from "@/report/view";

export function statusTone(status: RegionStatus): StatusTone {
  if (status === "on-track") return "good";
  if (status === "above-target") return "over";
  if (status === "insufficient-data") return "muted";
  return "warn";
}

export function formatSets(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function countStatuses(regions: RegionView[]): Record<RegionStatus, number> {
  const counts: Record<RegionStatus, number> = {
    "below-target": 0,
    "on-track": 0,
    "above-target": 0,
    "insufficient-data": 0,
  };
  for (const row of regions) counts[row.status] += 1;
  return counts;
}
