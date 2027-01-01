"use client";

import { Logo } from "@/components/Logo";
import Link from "next/link";
import { useEffect, useRef, type ComponentProps, type CSSProperties, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";

const VARIANT: Record<Variant, string> = {
  primary: "bg-ink text-bg hover:bg-accent disabled:bg-raised disabled:text-ink-3",
  secondary: "bg-raised text-ink hover:bg-line disabled:text-ink-3 disabled:hover:bg-raised",
  ghost: "text-ink-2 hover:text-ink hover:bg-raised disabled:text-ink-3",
};

export function buttonClass(variant: Variant = "primary", extra = ""): string {
  return `inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-5 text-[15px] font-semibold transition-[color,background-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:cursor-not-allowed ${VARIANT[variant]} ${extra}`;
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={buttonClass(variant, className)} {...props} />;
}

export function TextLink({ className = "", ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={`inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium text-accent hover:text-accent-hover ${className}`}
      {...props}
    />
  );
}

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex min-h-11 shrink-0 items-center text-ink">
      <Logo className="h-7 max-[359px]:h-6" />
    </Link>
  );
}

export function DemoBadge() {
  return (
    <span className="whitespace-nowrap rounded-full bg-warn/15 px-2.5 py-0.5 text-[12px] font-medium leading-[18px] text-warn">
      Demo report
    </span>
  );
}

/** Marks a report graded on a past stretch, so "last 6 weeks" isn't read as this month. */
export function TestPeriodBadge({ period }: { period: { from: string; to: string } }) {
  const day = (date: string, year: boolean) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(year ? { year: "numeric" } : {}),
      timeZone: "UTC",
    });
  const sameYear = period.from.slice(0, 4) === period.to.slice(0, 4);
  return (
    <span className="rounded-full bg-warn/15 px-2.5 py-0.5 text-[12px] font-medium leading-[18px] text-warn">
      Test: {day(period.from, !sameYear)} – {day(period.to, true)}
    </span>
  );
}

export type StatusTone = "good" | "warn" | "over" | "muted" | "bad";

const TONE_TEXT: Record<StatusTone, string> = {
  good: "text-good",
  warn: "text-warn",
  over: "text-over",
  muted: "text-ink-3",
  bad: "text-bad",
};

const TONE_DOT: Record<StatusTone, string> = {
  good: "bg-good",
  warn: "bg-warn",
  over: "bg-over",
  muted: "bg-ink-3",
  bad: "bg-bad",
};

export function StatusLabel({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[14px] font-medium leading-[22px] ${TONE_TEXT[tone]}`}>
      <span aria-hidden className={`h-2.5 w-2 shrink-0 rounded-[2px] ${TONE_DOT[tone]}`} />
      {children}
    </span>
  );
}

export function toneText(tone: StatusTone): string {
  return TONE_TEXT[tone];
}

const ICON_PATH = {
  "arrow-right": "M4 10h12M11 5l5 5-5 5",
  "arrow-left": "M16 10H4M9 5l-5 5 5 5",
  "chevron-right": "M8 5l5 5-5 5",
  "chevron-down": "M5 8l5 5 5-5",
  check: "M4 10.5l4 4 8-9",
  close: "M5 5l10 10M15 5L5 15",
} as const;

/** Decorative: whatever it sits in carries the text. */
export function Icon({ name, className = "" }: { name: keyof typeof ICON_PATH; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-[18px] w-[18px] shrink-0 ${className}`}
    >
      <path d={ICON_PATH[name]} />
    </svg>
  );
}

/**
 * A bar of countable blocks: one per weekly set, or one per point of a score.
 * `band` marks a target range. Decorative: the numbers are always shown as text.
 */
export function Blocks({
  count,
  value,
  tone,
  band,
  animate = false,
  className = "h-3",
}: {
  count: number;
  value: number;
  tone: StatusTone;
  band?: { min: number; max: number };
  animate?: boolean;
  className?: string;
}) {
  const pct = (n: number) => `${Math.min(100, Math.max(0, (n / count) * 100))}%`;
  const range = band ? { left: pct(band.min), width: `calc(${pct(band.max)} - ${pct(band.min)})` } : null;
  return (
    <span aria-hidden className="block w-full">
      <span
        className={`hg-blocks relative block w-full overflow-hidden bg-line ${className}`}
        style={{ "--n": count } as CSSProperties}
      >
        {range ? <span className="absolute inset-y-0 bg-ink-3/45" style={range} /> : null}
        <span
          className={`absolute inset-y-0 left-0 ${animate ? "hg-fill" : ""} ${TONE_DOT[tone]}`}
          style={{ width: pct(value) }}
        />
      </span>
      {range ? (
        <span className="relative mt-1 block h-[3px]">
          <span className="absolute inset-y-0 rounded-full bg-ink-2" style={range} />
        </span>
      ) : null}
    </span>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`hg-spin inline-block h-4 w-4 rounded-full border-2 border-current border-r-transparent ${className}`}
    />
  );
}

/**
 * Native modal dialog: the browser traps focus and handles Escape. Focus goes
 * back to whatever opened it when it closes.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onClose={() => {
        onClose();
        if (opener.current instanceof HTMLElement) opener.current.focus();
      }}
      onClick={(event) => {
        if (event.target === ref.current) ref.current?.close();
      }}
      className="m-auto max-h-[85vh] w-[min(640px,calc(100vw-32px))] overflow-y-auto rounded-card bg-surface p-0 text-ink"
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
        <h2 id="dialog-title" className="hg-h2">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-2 hover:bg-raised hover:text-ink"
        >
          <Icon name="close" />
          <span className="sr-only">Close</span>
        </button>
      </div>
      <div className="px-6 py-5">{children}</div>
    </dialog>
  );
}
