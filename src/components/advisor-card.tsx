"use client";

import { ArrowDownRight, ChevronDown, Leaf, Loader2, MessageCircle, Search, Sparkles, TrendingUp, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { AdvisorPlan } from "@/lib/advisor";

interface Res {
  plan: AdvisorPlan;
  source: "claude" | "gemini" | "rules";
  aiEnabled: boolean;
  sampleDemand: boolean;
  tomorrow: string;
}

const ICON = {
  make_less: ArrowDownRight,
  make_more: TrendingUp,
  list_new: Search,
  sell_better: TrendingUp,
  recovery: Leaf,
} as const;

/**
 * Tomorrow's plan. Shows the instant rule-based plan first, then swaps in Claude's wording
 * when it arrives (cached on the server, so usually instant after the first load).
 */
export function AdvisorCard({ supplierId, compact }: { supplierId?: string; compact?: boolean }) {
  const [data, setData] = useState<Res | null>(null);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [lang, setLang] = useState<"en" | "pcm">("en");
  const [open, setOpen] = useState(!compact);

  useEffect(() => {
    let live = true;
    const q = supplierId ? `supplier=${encodeURIComponent(supplierId)}&` : "";
    fetch(`/api/ai/advisor?${q}ai=0`)
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        if (j.error) return setError(j.error);
        setData(j);
        if (!j.aiEnabled) return;
        setThinking(true);
        return fetch(`/api/ai/advisor?${q}`)
          .then((r) => r.json())
          .then((k) => live && !k.error && setData(k))
          .finally(() => live && setThinking(false));
      })
      .catch(() => live && setError("Couldn't load tomorrow's plan."));
    return () => {
      live = false;
    };
  }, [supplierId]);

  if (error) return null;

  return (
    <section className="rounded-3xl bg-ink text-white p-4 sm:p-6 relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-leaf/40 blur-3xl" />
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs uppercase tracking-[.14em] text-white/60">
            <Sparkles size={14} className="text-[#9fd8b4]" /> Tomorrow&apos;s plan{data ? ` · ${data.tomorrow}` : ""}
          </div>
          {data && (
            <span className="chip bg-white/10 text-white/80 font-normal">
              {thinking ? (
                <>
                  <Loader2 size={11} className="animate-spin" /> AI is writing…
                </>
              ) : data.source === "claude" ? (
                "Written by Claude"
              ) : data.source === "gemini" ? (
                "Written by Gemini"
              ) : data.aiEnabled ? (
                "Smart rules"
              ) : (
                "Smart rules · AI off"
              )}
            </span>
          )}
        </div>

        {!data ? (
          <div className="mt-4 space-y-2 animate-pulse">
            <div className="h-6 w-3/4 rounded bg-white/10" />
            <div className="h-4 w-1/2 rounded bg-white/10" />
          </div>
        ) : (
          <>
            <h2 className={`font-display leading-snug mt-2 ${compact ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"}`}>{data.plan.headline}</h2>
            {open && (
            <ul className="mt-4 grid gap-2 md:grid-cols-2">
              {data.plan.actions.map((a, i) => {
                const Icon = ICON[a.kind] ?? Sparkles;
                return (
                  <li key={i} className="flex gap-3 rounded-2xl bg-white/[.07] p-3 min-w-0">
                    <span className="size-8 shrink-0 rounded-full bg-[#9fd8b4]/15 text-[#9fd8b4] grid place-items-center">
                      <Icon size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="font-medium text-sm leading-snug">{a.title}</div>
                      <div className="text-xs text-white/65 leading-snug mt-0.5">{a.detail}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
              {compact && (
                <button onClick={() => setOpen((o) => !o)} className="btn !rounded-full bg-white/10 hover:bg-white/15 !py-1.5" aria-expanded={open}>
                  <ChevronDown size={15} className={open ? "rotate-180 transition" : "transition"} />
                  {open ? "Hide tips" : `See all ${data.plan.actions.length} tips`}
                </button>
              )}
              <button onClick={() => setPreview(true)} className="btn !rounded-full bg-[#25d366] text-[#0b3b1f] hover:brightness-95 !py-1.5">
                <MessageCircle size={15} /> {compact ? "WhatsApp message" : "See the WhatsApp message"}
              </button>
              <span className={`text-[11px] text-white/50 leading-snug ${compact && !open ? "hidden sm:inline" : ""}`}>
                From your sales history and what buyers near you searched for{data.sampleDemand ? " (includes sample demo activity)" : ""}.
              </span>
            </div>
          </>
        )}
      </div>

      {preview && data && (
        <div className="fixed inset-0 z-50 bg-ink/50 grid place-items-end sm:place-items-center p-0 sm:p-4" onClick={() => setPreview(false)}>
          <div className="sheet w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl overflow-hidden bg-[#efe7dc] text-ink shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="WhatsApp preview">
            <div className="bg-[#075e54] text-white px-4 py-3 flex items-center gap-3">
              <span className="size-9 rounded-full bg-white/15 grid place-items-center font-display">R</span>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm">ReStocka</div>
                <div className="text-[11px] text-white/70">Sent every evening at 7pm</div>
              </div>
              <button onClick={() => setPreview(false)} aria-label="Close" className="size-8 grid place-items-center rounded-full hover:bg-white/10">
                <X size={17} />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-1 rounded-full bg-white/70 p-1 text-xs">
                {(
                  [
                    ["en", "English"],
                    ["pcm", "Pidgin"],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} onClick={() => setLang(k)} className={`rounded-full py-1.5 ${lang === k ? "bg-[#075e54] text-white" : "text-ink/70"}`}>
                    {l}
                  </button>
                ))}
              </div>
              <div className="rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line shadow-sm max-h-[50vh] overflow-y-auto">
                {lang === "en" ? data.plan.whatsappEnglish : data.plan.whatsappPidgin}
                <div className="text-right text-[10px] text-muted mt-1">19:00</div>
              </div>
              <p className="text-[11px] text-ink/60 text-center leading-snug">Preview. Sending on WhatsApp starts when the messaging provider is connected for the pilot.</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
