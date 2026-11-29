"use client";

import { Info, X } from "lucide-react";
import { useState } from "react";
import type { BatchStatus } from "@/lib/types";

const STATUS: Record<BatchStatus, { label: string; cls: string }> = {
  fresh: { label: "Fresh", cls: "bg-leaf-soft text-leaf-dark" },
  closing: { label: "Closing", cls: "bg-amber-soft text-[#8a5a12]" },
  critical: { label: "Critical · <6h", cls: "bg-tomato-soft text-tomato" },
  tier2: { label: "Tier 2 · feed/compost", cls: "bg-plum-soft text-plum" },
  expired: { label: "Expired", cls: "bg-[#eee] text-[#666]" },
  sold_out: { label: "Sold out", cls: "bg-ink text-white" },
  withdrawn: { label: "Withdrawn", cls: "bg-[#eee] text-[#666]" },
};

export function StatusBadge({ status }: { status: BatchStatus }) {
  const s = STATUS[status];
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}

export function ConditionBadge({ c }: { c: "fresh" | "soft" | "tier2_only" }) {
  if (c === "fresh") return null;
  return c === "soft" ? (
    <span className="chip bg-amber-soft text-[#8a5a12]">Soft · sell today</span>
  ) : (
    <span className="chip bg-plum-soft text-plum">Feed/compost only</span>
  );
}

export function timeLeft(hours: number) {
  if (hours <= 0) return "ended";
  const h = Math.floor(hours);
  const m = Math.floor((hours - h) * 60);
  return h ? `${h}h ${m}m left` : `${m}m left`;
}

export function clock(t: number) {
  return new Date(t).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", hour12: true });
}

export const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

/** ₦3.64M / ₦819k for headline figures; use with title={naira(n)} so the exact value is one hover away. */
export function nairaCompact(n: number) {
  const a = Math.abs(n);
  if (a >= 1_000_000) return "₦" + (n / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2) + "M";
  if (a >= 100_000) return "₦" + Math.round(n / 1000) + "k";
  return naira(n);
}

export function KpiCard({
  label,
  display,
  exact,
  formula,
  window,
  hint,
  tone = "leaf",
  size = "lg",
}: {
  label: string;
  display: string;
  exact?: string;
  formula: string;
  window: string;
  hint?: string;
  tone?: "leaf" | "tomato" | "plum" | "amber" | "ink";
  size?: "lg" | "sm";
}) {
  const [open, setOpen] = useState(false);
  const color = { leaf: "text-leaf", tomato: "text-tomato", plum: "text-plum", amber: "text-[#a86b10]", ink: "text-ink" }[tone];
  return (
    <div className={`card relative min-w-0 flex flex-col ${size === "lg" ? "p-5" : "p-4"}`}>
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="text-xs font-medium text-muted leading-snug min-w-0">{label}</div>
        <button aria-label={`How is ${label} calculated?`} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="shrink-0 p-0.5 rounded-md text-muted hover:text-ink hover:bg-cream">
          <Info size={14} />
        </button>
      </div>
      <div
        title={exact ?? display}
        className={`num font-display leading-tight mt-2 pb-0.5 truncate ${color} ${size === "lg" ? "text-[clamp(1.75rem,2.6vw,2.5rem)]" : "text-[clamp(1.4rem,2vw,1.75rem)]"}`}
      >
        {display}
      </div>
      {hint && <div className="text-xs text-muted mt-2 leading-snug">{hint}</div>}
      {open && (
        <div className="mt-3 rounded-lg bg-cream border border-line p-2.5 text-[11px] leading-relaxed pop">
          <div className="font-mono text-ink break-words">{formula}</div>
          <div className="text-muted mt-1">Window: {window}</div>
        </div>
      )}
    </div>
  );
}

export function SectionTitle({ children, sub, right }: { children: React.ReactNode; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 mb-3">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-display text-xl leading-tight">{children}</h2>
        {sub && <p className="text-sm text-muted mt-0.5 text-pretty">{sub}</p>}
      </div>
      {right && <div className="min-w-0 max-w-full">{right}</div>}
    </div>
  );
}

export function Thumb({ photo, emoji, size = 56 }: { photo?: string; emoji: string; size?: number }) {
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photo} alt="" className="rounded-xl object-cover shrink-0" style={{ width: size, height: size }} />
  ) : (
    <div className="rounded-xl bg-cream border border-line grid place-items-center shrink-0" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      {emoji}
    </div>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-ink/40 backdrop-blur-[2px]" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className={`sheet w-full ${wide ? "sm:max-w-lg" : "sm:max-w-md"} bg-paper rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88vh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-paper/95 backdrop-blur px-5 pt-3 pb-2 flex flex-col items-center sm:pt-5 z-10">
          <div className="sm:hidden h-1 w-10 rounded-full bg-line mb-3" />
          <div className="w-full flex items-center justify-between gap-3">
            <div className="font-display text-lg leading-tight min-w-0">{title}</div>
            <button onClick={onClose} aria-label="Close" className="shrink-0 size-8 grid place-items-center rounded-full hover:bg-cream text-muted">
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="px-5">{children}</div>
      </div>
    </div>
  );
}

/** "Viewing as" persona picker used in page headers. */
export function PersonaSelect<T extends string>({ value, options, onChange, label = "Viewing as" }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <label className="inline-flex items-center gap-2 rounded-full border border-line bg-paper pl-3 pr-1 py-1 text-sm max-w-full">
      <span className="text-muted whitespace-nowrap text-xs">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="min-w-0 bg-cream rounded-full px-2.5 py-1 font-medium outline-none cursor-pointer truncate">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PageHeader({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-[11px] uppercase tracking-[.14em] text-muted">{eyebrow}</p>}
        <h1 className="font-display text-[clamp(1.75rem,4vw,2.25rem)] leading-tight">{title}</h1>
      </div>
      {right}
    </div>
  );
}

export const DAY_FULL: Record<string, string> = { Mon: "Mondays", Tue: "Tuesdays", Wed: "Wednesdays", Thu: "Thursdays", Fri: "Fridays", Sat: "Saturdays", Sun: "Sundays" };

/** "1 loaf", "48 loaves", "20 bunches". */
export function units(n: number, unit: string) {
  if (n === 1) return `${n} ${unit}`;
  const irregular: Record<string, string> = { loaf: "loaves", kg: "kg" };
  const p = irregular[unit] ?? (/(ch|sh|s|x)$/.test(unit) ? unit + "es" : unit + "s");
  return `${n} ${p}`;
}
