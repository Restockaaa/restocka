"use client";

import { Ban, Pencil, ShieldAlert, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { useStore } from "@/components/store-provider";
import { PageHeader, Sheet, Thumb, clock, naira, timeLeft } from "@/components/ui";
import { CATEGORIES, CATEGORY_LIST, haversineKm } from "@/lib/catalog";
import { tier2CutoffHours } from "@/lib/pricing";
import type { CategoryKey } from "@/lib/types";

const KIND: Record<string, string> = { pig_farm: "🐖 Pig farm", poultry_farm: "🐔 Poultry farm", fish_farm: "🐟 Fish farm", compost: "🪱 Compost (black soldier fly)" };

export default function FarmPage() {
  const { snap, act, toast, me } = useStore();
  const buyerId = me?.buyerId ?? "";
  const [editing, setEditing] = useState(false);

  const buyer = snap?.buyers.find((b) => b.id === buyerId);
  const order = snap?.standingOrders.find((o) => o.buyerId === buyerId);

  const offers = useMemo(() => {
    if (!snap) return [];
    return snap.tier2
      .map((t) => ({ batch: snap.batches.find((b) => b.id === t.batchId)!, match: t.matches.find((m) => m.buyer.id === buyerId)! }))
      .filter((x) => x.match && x.batch);
  }, [snap, buyerId]);

  const upcoming = useMemo(() => {
    if (!snap || !order || !buyer) return [];
    return snap.batches.filter((b) => !b.terminal && b.status === "critical" && order.categories.includes(b.category) && CATEGORIES[b.category].tier2Hours > 0 && haversineKm(buyer, b.supplier) <= order.maxDistanceKm);
  }, [snap, order, buyer]);

  const mine = (snap?.reservations ?? []).filter((r) => r.buyerId === buyerId);
  const weekKg = mine.filter((r) => r.status !== "released" && r.createdAt > (snap?.now ?? 0) - 7 * 86400_000).reduce((s, r) => s + r.qty * (r.batch?.unitKg ?? 0), 0);

  if (!snap || !buyer || !order) return <div className="text-muted">Loading…</div>;
  const isPig = buyer.kind === "pig_farm";
  const available = offers.filter((o) => !o.match.blocked);
  const blocked = offers.filter((o) => o.match.blocked);
  const toggleCat = (c: CategoryKey) => {
    const next = order.categories.includes(c) ? order.categories.filter((x) => x !== c) : [...order.categories, c];
    act("updateStandingOrder", { id: order.id, patch: { categories: next } });
  };
  const cats = order.categories.map((c) => CATEGORIES[c].label.toLowerCase());
  const catText = cats.length > 1 ? `${cats.slice(0, -1).join(", ")} and ${cats[cats.length - 1]}` : (cats[0] ?? "nothing yet");

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={buyer.name}
        title="Feed and inputs, below market price"
      />

      {/* Standing order as one readable sentence */}
      <div className="card p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-muted">{KIND[buyer.kind]} · your standing order</div>
            <p className="mt-1 text-sm leading-relaxed">
              Up to <b className="num">{order.maxKgPerWeek} kg</b> a week of <b>{catText}</b> within <b className="num">{order.maxDistanceKm} km</b>.
            </p>
          </div>
          <button onClick={() => setEditing(true)} className="btn-ghost !px-3 !py-1.5">
            <Pencil size={14} /> Edit
          </button>
        </div>
        <div className="mt-4">
          <div className="flex justify-between text-xs text-muted mb-1.5">
            <span>This week</span>
            <span className="num">
              {Math.round(weekKg)} of {order.maxKgPerWeek} kg
            </span>
          </div>
          <div className="h-2 rounded-full bg-cream overflow-hidden">
            <div className="h-full bg-plum rounded-full transition-all" style={{ width: `${Math.min(100, (weekKg / order.maxKgPerWeek) * 100)}%` }} />
          </div>
        </div>
        {isPig && (
          <p className="mt-3 text-xs text-muted flex gap-1.5">
            <ShieldAlert size={13} className="text-tomato shrink-0 mt-px" /> Food with meat or fish is never sent to pig farms. Swill feeding spreads African swine fever.
          </p>
        )}
      </div>

      <section>
        <h2 className="font-display text-lg mb-2">
          Available now <span className="text-muted font-sans text-sm num">({available.length})</span>
        </h2>
        {available.length === 0 ? (
          <div className="card p-8 text-center">
            <div className="text-3xl">🌾</div>
            <div className="font-medium mt-2">Nothing right now</div>
            <p className="text-sm text-muted max-w-sm mx-auto">Unsold food lands here by itself near closing time. In the demo, open Demo and move the clock forward.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {available.map(({ batch: b, match: m }) => {
              const kg = b.qtyRemaining * b.unitKg;
              return (
                <li key={b.id} className="card p-4 flex flex-wrap sm:flex-nowrap items-center gap-3">
                  <Thumb photo={b.photo} emoji={b.emoji} size={48} />
                  <div className="flex-1 min-w-0 basis-48">
                    <div className="font-medium leading-snug">{b.item}</div>
                    <div className="text-xs text-muted mt-0.5">
                      {b.supplier.name.split(" · ")[0]} · <span className="num">{m.km} km</span> · {timeLeft(b.hoursLeft)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4 w-full sm:w-auto">
                    <div className="sm:text-right">
                      <div className="num font-display text-xl leading-tight">{Math.round(kg)} kg</div>
                      <div className="num text-xs text-muted">
                        {naira(kg * b.tier2PricePerKg)} · {naira(b.tier2PricePerKg)}/kg
                      </div>
                    </div>
                    <button
                      className="btn bg-plum text-white hover:brightness-110 !rounded-full"
                      onClick={async () => {
                        const out = await act("reserve", { batchId: b.id, buyerId, qty: b.qtyRemaining });
                        if (out.ok) toast(`Accepted ${Math.round(kg)} kg. Your pickup code is below.`);
                      }}
                    >
                      <Truck size={15} /> Accept
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {blocked.length > 0 && (
          <div className="mt-2 space-y-1">
            {blocked.map(({ batch: b, match: m }) => (
              <div key={b.id} className="text-xs text-muted flex items-center gap-1.5 px-1">
                <Ban size={12} className="text-tomato shrink-0" />
                <span className="truncate">
                  {b.item}: {m.blocked}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {mine.length > 0 && (
        <section>
          <h2 className="font-display text-lg mb-2">Your pickups</h2>
          <ul className="card divide-y divide-line">
            {mine.map((r) => (
              <li key={r.id} className="p-3.5 flex items-center justify-between gap-3">
                <div className="text-sm min-w-0">
                  <div className="font-medium leading-snug">
                    {Math.round(r.qty * (r.batch?.unitKg ?? 0))} kg · {r.batch?.item}
                  </div>
                  <div className="text-xs text-muted leading-snug mt-0.5">
                    {r.batch?.supplier.name} · invoiced weekly · {naira(r.amount)}
                  </div>
                </div>
                {r.status === "paid" ? <span className="font-mono text-lg tracking-[.25em] bg-cream rounded-xl px-3 py-1 shrink-0">{r.pickupCode}</span> : <span className="chip bg-ink text-white">{r.status === "collected" ? "Collected" : r.status.replace("_", " ")}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {upcoming.length > 0 && (
        <section>
          <h2 className="font-display text-lg">Might come your way</h2>
          <p className="text-sm text-muted mb-2">Still on sale to people. If it doesn&apos;t sell, it comes to you.</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0">
            {upcoming.map((b) => (
              <div key={b.id} className="card p-3 flex items-center gap-3 shrink-0 w-64">
                <Thumb photo={b.photo} emoji={b.emoji} size={40} />
                <div className="text-sm min-w-0">
                  <div className="font-medium truncate">{b.item}</div>
                  <div className="text-xs text-muted num">
                    ~{Math.round(b.qtyRemaining * b.unitKg)} kg · from {clock(b.deadline - tier2CutoffHours(b) * 3600_000)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <Sheet open={editing} onClose={() => setEditing(false)} title="Standing order">
        <div className="space-y-6 pb-2">
          <div>
            <div className="text-sm font-medium mb-2">What you take</div>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_LIST.filter((c) => c.tier2Hours > 0).map((c) => {
                const on = order.categories.includes(c.key);
                return (
                  <button key={c.key} onClick={() => toggleCat(c.key)} className={`rounded-full border px-3 py-1.5 text-sm ${on ? "bg-plum-soft text-plum border-plum/30 font-medium" : "border-line text-muted"}`}>
                    {c.emoji} {c.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="flex justify-between text-sm mb-2">
              <span className="font-medium">Most per week</span>
              <span className="num text-muted">{order.maxKgPerWeek} kg</span>
            </div>
            <input type="range" min={20} max={1000} step={10} value={order.maxKgPerWeek} onChange={(e) => act("updateStandingOrder", { id: order.id, patch: { maxKgPerWeek: +e.target.value } })} className="w-full accent-plum" />
          </div>
          <div>
            <div className="flex justify-between text-sm mb-2">
              <span className="font-medium">How far you&apos;ll collect</span>
              <span className="num text-muted">{order.maxDistanceKm} km</span>
            </div>
            <input type="range" min={2} max={40} value={order.maxDistanceKm} onChange={(e) => act("updateStandingOrder", { id: order.id, patch: { maxDistanceKm: +e.target.value } })} className="w-full accent-plum" />
          </div>
          <label className={`flex items-start gap-3 rounded-2xl border border-line p-3 text-sm ${isPig ? "opacity-70" : ""}`}>
            <input type="checkbox" disabled={isPig} checked={order.acceptsMeat && !isPig} onChange={(e) => act("updateStandingOrder", { id: order.id, patch: { acceptsMeat: e.target.checked } })} className="accent-plum size-4 mt-0.5" />
            <span>
              Accept food with meat or fish
              {isPig && <span className="block text-xs text-tomato mt-0.5">Not allowed for pig farms (African swine fever).</span>}
            </span>
          </label>
          <button className="btn-primary w-full !py-3 !rounded-full" onClick={() => setEditing(false)}>
            Done
          </button>
        </div>
      </Sheet>
    </div>
  );
}
