import { Icon } from "@/components/ui";
import type { ComparisonRow } from "@/report/view";
import { ACTIVE_ROUTINE_WEEKS } from "@/scoring";

type Slot = NonNullable<ComparisonRow["current"]>;

/** One block per set. Blocks past `kept` are new (blue) or, on the current side, going away. */
function SetBlocks({ sets, kept, side }: { sets: number; kept: number; side: "current" | "suggested" }) {
  return (
    <span aria-hidden className="mt-2 flex flex-wrap gap-[3px]">
      {Array.from({ length: Math.round(sets) }, (_, index) => {
        const stays = index < kept;
        const look = stays ? "bg-ink-3" : side === "suggested" ? "bg-accent" : "border border-dashed border-ink-3";
        return <span key={index} className={`h-4 w-2.5 rounded-[2px] ${look}`} />;
      })}
    </span>
  );
}

function SlotView({ label, slot, empty, kept, side }: {
  label: string;
  slot?: Slot;
  empty: string;
  kept: number;
  side: "current" | "suggested";
}) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] leading-[20px] text-ink-3">{label}</p>
      {slot ? (
        <>
          <p className="font-medium text-ink">{slot.name}</p>
          <p className="text-[14px] leading-[22px] tabular-nums text-ink-2">
            {slot.sets} set{slot.sets === 1 ? "" : "s"}
            {slot.reps ? ` × ${slot.reps} reps` : ""}
          </p>
          <SetBlocks sets={slot.sets} kept={kept} side={side} />
        </>
      ) : (
        <p className="text-ink-3">{empty}</p>
      )}
    </div>
  );
}

function Pair({ children }: { children: [React.ReactNode, React.ReactNode] }) {
  return (
    <div className="mt-2 grid grid-cols-1 gap-3 min-[480px]:grid-cols-[1fr_auto_1fr] min-[480px]:gap-4">
      {children[0]}
      <Icon name="arrow-right" className="mt-6 hidden text-ink-3 min-[480px]:block" />
      {children[1]}
    </div>
  );
}

function OrderLists({ order }: { order: NonNullable<ComparisonRow["order"]> }) {
  const lists = [
    { label: "Current order", names: order.from },
    { label: "Suggested order", names: order.to },
  ];
  return (
    <div className="mt-2 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 min-[480px]:gap-6">
      {lists.map(({ label, names }, side) => (
        <div key={label} className="min-w-0">
          <p className="text-[13px] leading-[20px] text-ink-3">{label}</p>
          <ol className="list-inside list-decimal text-[15px] leading-[24px]">
            {names.map((name, index) => {
              const same = order.from[index] === order.to[index];
              return (
                <li key={name} className={same ? "text-ink-3" : side === 1 ? "font-medium text-accent" : "text-ink"}>
                  {name}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

function ChangeBody({ row }: { row: ComparisonRow }) {
  if (row.order) return <OrderLists order={row.order} />;
  if (row.resume) {
    return (
      <>
        <Pair>
          <div className="min-w-0">
            <p className="text-[13px] leading-[20px] text-ink-3">Logged</p>
            <p className="text-ink-2">Not in the last {ACTIVE_ROUTINE_WEEKS} weeks</p>
          </div>
          <div className="min-w-0">
            <p className="text-[13px] leading-[20px] text-ink-3">Suggested</p>
            <p className="font-medium text-ink">Once a week, as saved in Hevy</p>
          </div>
        </Pair>
        {row.resume.exercises.length > 0 ? (
          <p className="mt-3 text-[14px] leading-[22px] text-ink-3">{row.resume.exercises.join(", ")}</p>
        ) : null}
      </>
    );
  }
  const { current, suggested } = row;
  // Sets carry over only when it's the same exercise.
  const kept = current && suggested && current.name === suggested.name ? Math.min(current.sets, suggested.sets) : 0;
  return (
    <Pair>
      <SlotView label="Current" slot={current} empty="Nothing here yet" kept={suggested ? kept : 0} side="current" />
      <SlotView label="Suggested" slot={suggested} empty="Removed" kept={kept} side="suggested" />
    </Pair>
  );
}

/** What a suggestion changes, routine by routine, with each set drawn as a block. */
export function ChangeRows({ rows }: { rows: ComparisonRow[] }) {
  return (
    <ul className="divide-y divide-line rounded-control bg-bg px-4">
      {rows.map((row, index) => (
        <li key={`${row.dayTitle}-${index}`} className="py-4">
          <p className="text-[15px] font-semibold leading-[22px] text-ink">
            {row.toDayTitle !== undefined ? `${row.dayTitle} to ${row.toDayTitle}` : row.dayTitle}
          </p>
          <ChangeBody row={row} />
        </li>
      ))}
    </ul>
  );
}
