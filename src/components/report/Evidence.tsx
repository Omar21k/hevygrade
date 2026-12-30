import type { Evidence } from "@/report/view";

/** The numbers behind a move, one labeled line each. */
export function EvidenceList({ items }: { items: Evidence[] }) {
  if (items.length === 0) return null;
  return (
    <dl className="flex max-w-[860px] flex-col gap-2">
      {items.map((item) => (
        <div key={item.label} className="grid grid-cols-1 gap-x-4 text-[15px] leading-[24px] sm:grid-cols-[92px_1fr]">
          <dt className="font-medium text-ink-3">{item.label}</dt>
          <dd className={item.label === "Check" ? "text-ink" : "text-ink-2"}>{item.text}</dd>
        </div>
      ))}
    </dl>
  );
}
