"use client";

import { BadgeCheck, Camera, ChevronDown, KeyRound, Lightbulb, MessageCircle, Sprout } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { QuickList } from "@/components/quick-list";
import { useStore } from "@/components/store-provider";
import { DAY_FULL, PageHeader, Thumb, naira, timeLeft, units } from "@/components/ui";
import { WhatsAppSim } from "@/components/whatsapp-sim";
import type { SkuForecast } from "@/lib/analytics";
import type { BatchView, SpoilageOutcome } from "@/lib/types";

/** One status signal per batch: the most urgent thing the seller needs to know. */
function statusOf(b: BatchView): { label: string; cls: string } {
  if (b.status === "tier2") return { label: "Offered to farms", cls: "bg-plum-soft text-plum" };
  if (b.status === "critical") return { label: timeLeft(b.hoursLeft), cls: "bg-tomato-soft text-tomato" };
  if (b.status === "closing") return { label: timeLeft(b.hoursLeft), cls: "bg-amber-soft text-[#8a5a12]" };
  return { label: timeLeft(b.hoursLeft), cls: "bg-leaf-soft text-leaf-dark" };
}

const OUTCOMES: [SpoilageOutcome, string][] = [
  ["fed_to_animals", "🐖 Fed to animals"],
  ["composted", "🪱 Composted"],
  ["donated", "🤝 Donated"],
  ["binned", "🗑 Thrown away"],
];

export default function SellPage() {
  const { snap, act, toast, me } = useStore();
  const supplierId = me?.supplierId ?? "";
  const [mode, setMode] = useState<"chat" | "photo">("chat");
  const [code, setCode] = useState("");
  const [handQty, setHandQty] = useState("");
  const [insight, setInsight] = useState<SkuForecast | null>(null);

  useEffect(() => {
    setInsight(null);
    if (!supplierId) return;
    fetch(`/api/analytics`)
      .then((r) => r.json())
      .then((j: { forecasts?: SkuForecast[] }) => {
        const best = (j.forecasts ?? []).filter((f) => f.insight).sort((a, b) => b.insight!.savingsMonthly - a.insight!.savingsMonthly)[0];
        setInsight(best ?? null);
      });
  }, [supplierId]);

  const supplier = snap?.suppliers.find((s) => s.id === supplierId);
  const [welcome, setWelcome] = useState(false);
  useEffect(() => setWelcome(new URLSearchParams(window.location.search).has("welcome")), []);
  useEffect(() => {
    if (supplier) setMode(supplier.channel === "whatsapp" ? "chat" : "photo");
  }, [supplier?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Today's batches only; older closed batches live in Insights.
  const batches = useMemo(() => (snap?.batches ?? []).filter((b) => b.supplierId === supplierId && b.listedAt > (snap?.now ?? 0) - 24 * 3600_000), [snap, supplierId]);
  const live = batches.filter((b) => !b.terminal);
  const needsLog = batches.filter((b) => b.terminal === "expired" && !b.spoilageLogged && b.qtyRemaining > 0);
  const closed = batches.filter((b) => b.terminal && !needsLog.includes(b));
  const pickups = (snap?.reservations ?? []).filter((r) => r.batch?.supplierId === supplierId && (r.status === "paid" || r.status === "pending_payment"));

  if (!snap || !supplier) return <div className="text-muted">Loading…</div>;
  const onShelf = live.reduce((s, b) => s + (b.status === "tier2" ? 0 : b.currentPrice * b.qtyRemaining), 0);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const out = await act<{ reservation: { collectedQty: number } }>("verifyPickup", { supplierId, code, qty: handQty || undefined });
    if (out.ok) {
      toast(`Code correct ✓ Hand over ${out.result?.reservation.collectedQty}.`);
      setCode("");
      setHandQty("");
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={supplier.name} title="List today's surplus" />

      {(welcome || batches.length === 0) && (
        <div className="rounded-2xl bg-ink text-white p-5 sm:p-6">
          <div className="text-xs uppercase tracking-[.14em] text-white/60">{welcome ? "Welcome to ReStocka" : "Getting started"}</div>
          <h2 className="font-display text-xl sm:text-2xl mt-1">Three steps to sell what&apos;s left today</h2>
          <ol className="mt-3 grid sm:grid-cols-3 gap-3 text-sm">
            {[
              ["Tell us what's left", "Type it like a WhatsApp message, or snap a photo."],
              ["We price it and find buyers", "The price drops as closing time nears. Farms take what people don't."],
              ["Hand it over", "Buyers pay first, then show a 6-digit code at pickup."],
            ].map(([t, d], i) => (
              <li key={t} className="rounded-xl bg-white/10 p-3">
                <span className="num font-display text-lg text-[#9fd8b4]">{i + 1}</span>
                <div className="font-medium mt-0.5">{t}</div>
                <div className="text-white/70 text-xs mt-0.5 leading-snug">{d}</div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* One-line summary instead of four stat cards */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
        <span>
          <b className="text-ink num">{live.length}</b> live
        </span>
        <span>
          <b className="text-ink num">{naira(onShelf)}</b> on the shelf
        </span>
        <span>
          <b className="text-ink num">{pickups.filter((p) => p.status === "paid").length}</b> to collect
        </span>
        {supplier.verified && (
          <span className="inline-flex items-center gap-1 text-leaf">
            <BadgeCheck size={15} /> Verified · ★ {supplier.rating}
          </span>
        )}
      </div>

      {insight?.insight && (
        <Link href="/insights" className="flex items-center gap-3 rounded-2xl bg-leaf-soft border border-leaf/15 p-3.5 hover:bg-leaf-soft/70">
          <span className="size-9 shrink-0 rounded-full bg-leaf text-white grid place-items-center">
            <Lightbulb size={17} />
          </span>
          <span className="min-w-0 text-sm leading-snug">
            <b className="text-leaf-dark">Make {insight.insight.cutPct}% less on {DAY_FULL[insight.insight.day]}</b>
            <span className="text-ink/80"> and save about {naira(insight.insight.savingsMonthly)} a month.</span>
          </span>
        </Link>
      )}

      <div className="grid grid-cols-1 gap-6 items-start [grid-template-areas:'urgent'_'list'_'live'] lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:[grid-template-areas:'list_urgent'_'list_live']">
        {/* ---------- List surplus ---------- */}
        <section className="space-y-3 min-w-0 [grid-area:list]">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-paper border border-line p-1">
            <button onClick={() => setMode("chat")} className={`btn !rounded-xl ${mode === "chat" ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
              <MessageCircle size={16} /> Chat
            </button>
            <button onClick={() => setMode("photo")} className={`btn !rounded-xl ${mode === "photo" ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
              <Camera size={16} /> Photo + form
            </button>
          </div>
          {mode === "chat" ? (
            <>
              <WhatsAppSim supplierId={supplier.id} supplierName={supplier.owner} />
              <p className="text-xs text-muted text-center px-6">Type it like you would on WhatsApp, in English, Pidgin or Yoruba. We do the rest.</p>
            </>
          ) : (
            <QuickList supplier={supplier} />
          )}
        </section>

        {/* ---------- Needs attention now (pickups, closing logs) ---------- */}
        {(pickups.length > 0 || needsLog.length > 0) && (
        <section className="space-y-5 min-w-0 [grid-area:urgent]">
          {pickups.length > 0 && (
            <div className="card p-4 sm:p-5">
              <h2 className="font-display text-lg flex items-center gap-2">
                <KeyRound size={17} className="text-leaf" /> Buyers coming to collect
              </h2>
              <ul className="mt-2 divide-y divide-line">
                {pickups.map((r) => (
                  <li key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium">
                        {r.qty} {r.batch?.unit}
                      </span>{" "}
                      {r.batch?.item}
                      <span className="block text-xs text-muted truncate">{r.buyer.name}</span>
                    </span>
                    <span className={`chip ${r.status === "paid" ? "bg-leaf-soft text-leaf-dark" : "bg-amber-soft text-[#8a5a12]"}`}>{r.status === "paid" ? (r.tier === 2 ? "Invoiced" : "Paid") : "Paying…"}</span>
                  </li>
                ))}
              </ul>
              <form onSubmit={verify} className="mt-3 flex gap-2">
                <input aria-label="Buyer's pickup code" className="input flex-1 min-w-0 font-mono tracking-[.3em] text-lg text-center" maxLength={6} inputMode="numeric" placeholder="Enter code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
                <button className="btn-primary" disabled={code.length !== 6}>
                  Confirm
                </button>
              </form>
              {code.length === 6 && (
                <input aria-label="Quantity handed over" className="input mt-2 pop" inputMode="numeric" placeholder="Handing over less? Enter the quantity (optional)" value={handQty} onChange={(e) => setHandQty(e.target.value)} />
              )}
            </div>
          )}

          {needsLog.map((b) => (
            <div key={b.id} className="card p-4 border-amber/40 bg-amber-soft/40">
              <div className="flex items-center gap-3">
                <Thumb photo={b.photo} emoji={b.emoji} size={40} />
                <div className="min-w-0 text-sm">
                  <div className="font-medium">What happened to the unsold {b.item.toLowerCase()}?</div>
                  <div className="text-xs text-muted">
                    {b.qtyRemaining} {b.unit} left at closing. This keeps your waste numbers honest.
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-3">
                {OUTCOMES.map(([k, l]) => (
                  <button key={k} onClick={() => act("logSpoilage", { batchId: b.id, outcome: k })} className="btn-ghost !justify-start !px-3">
                    {l}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
        )}

        {/* ---------- What's on sale ---------- */}
        <section className="space-y-5 min-w-0 [grid-area:live]">
          <div>
            <h2 className="font-display text-lg mb-2">On sale now</h2>
            {live.length === 0 ? (
              <div className="card p-6 text-center text-sm text-muted">Nothing on sale. Send a chat message or take a photo to list your first batch.</div>
            ) : (
              <ul className="card divide-y divide-line overflow-hidden">
                {live.map((b) => {
                  const st = statusOf(b);
                  const farms = snap.tier2.find((x) => x.batchId === b.id)?.matches.filter((m) => !m.blocked).length ?? 0;
                  return (
                    <li key={b.id} className="p-3.5 flex items-center gap-3">
                      <Thumb photo={b.photo} emoji={b.emoji} size={48} />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium leading-snug truncate">{b.item}</div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-muted">
                          <span className={`chip ${st.cls}`}>{st.label}</span>
                          <span className="num">
                            {b.qtyRemaining} of {units(b.qty, b.unit)} left
                          </span>
                          {b.status === "tier2" && farms > 0 && (
                            <span className="inline-flex items-center gap-1 text-plum">
                              <Sprout size={12} /> {farms} farm{farms > 1 ? "s" : ""}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {b.status === "tier2" ? (
                          <div className="num font-display text-lg leading-tight text-plum">
                            {naira(b.tier2PricePerKg)}
                            <span className="text-xs font-sans text-muted">/kg</span>
                          </div>
                        ) : (
                          <>
                            <div className="num font-display text-lg leading-tight text-leaf">{naira(b.currentPrice)}</div>
                            <div className="num text-[11px] text-muted">−{b.discountPct}%</div>
                          </>
                        )}
                        <button onClick={() => act("withdraw", { batchId: b.id })} className="text-[11px] text-muted hover:text-tomato underline-offset-2 hover:underline">
                          Remove
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {closed.length > 0 && (
            <details className="group">
              <summary className="cursor-pointer list-none text-sm text-muted inline-flex items-center gap-1 hover:text-ink">
                <ChevronDown size={15} className="group-open:rotate-180 transition" /> Closed batches ({closed.length})
              </summary>
              <ul className="mt-2 space-y-1.5 text-sm">
                {closed.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 rounded-xl bg-paper border border-line px-3 py-2">
                    <span className="truncate">
                      {b.emoji} {b.item}
                    </span>
                    <span className="text-xs text-muted shrink-0">{b.terminal === "sold_out" ? "Sold out" : b.spoilageLogged ? b.spoilageLogged.replace(/_/g, " ") : b.terminal}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-xs text-muted">Prices drop by themselves as the pickup deadline gets closer. Anything still unsold near the end is offered to farms.</p>
        </section>
      </div>
    </div>
  );
}
