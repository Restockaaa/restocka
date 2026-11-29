"use client";

import { BadgeCheck, ChevronRight, CreditCard, Landmark, List, Loader2, Map as MapIcon, Minus, Phone, Plus, Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LagosMap } from "@/components/lagos-map";
import { useStore } from "@/components/store-provider";
import { PageHeader, Sheet, Thumb, clock, naira, timeLeft, units } from "@/components/ui";
import { CATEGORY_LIST, haversineKm } from "@/lib/catalog";
import type { Snapshot } from "@/lib/store";
import type { BatchView, CategoryKey } from "@/lib/types";

/** Where distances are measured from when nobody is signed in (UNILAG, Akoka). */
const DEFAULT_SPOT = { lat: 6.5158, lng: 3.3896, zone: "Akoka" };
type Sort = "near" | "ending" | "discount";
type Res = Snapshot["reservations"][number];
type Deal = BatchView & { km: number };

const SORTS: { value: Sort; label: string }[] = [
  { value: "near", label: "Closest first" },
  { value: "ending", label: "Ending soonest" },
  { value: "discount", label: "Biggest discount" },
];

/** A random id kept in this browser, so repeat searches aren't double-counted. Not linked to a person. */
function visitorId() {
  try {
    let v = localStorage.getItem("rs_visitor");
    if (!v) {
      v = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16);
      localStorage.setItem("rs_visitor", v);
    }
    return v;
  } catch {
    return undefined;
  }
}

/** Demand signals for sellers' Demand Insights. Fire-and-forget; never blocks the page. */
function track(body: { kind: "search" | "view"; text?: string; batchId?: string; results?: number }) {
  fetch("/api/track", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, visitor: visitorId() }), keepalive: true }).catch(() => {});
}

function urgency(d: Deal) {
  if (d.status === "critical") return "bg-tomato-soft text-tomato";
  if (d.status === "closing") return "bg-amber-soft text-[#8a5a12]";
  return "bg-leaf-soft text-leaf-dark";
}

function note(d: Deal) {
  if (d.cookedAt) return `Cooked at ${clock(d.cookedAt)}`;
  if (d.condition === "soft") return "Soft, best used today";
  if (d.storage === "frozen") return "Kept frozen";
  if (d.storage === "chilled") return "Kept chilled";
  return null;
}

export default function MarketPage() {
  const { snap, act, me: user } = useStore();
  const [loginPrompt, setLoginPrompt] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const [cat, setCat] = useState<CategoryKey | "all">("all");
  const [sort, setSort] = useState<Sort>("near");
  const [q, setQ] = useState("");
  const [maxKm, setMaxKm] = useState(20);
  const [filters, setFilters] = useState(false);
  const [orders, setOrders] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [reserveFor, setReserveFor] = useState<Deal | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);

  const buyerId = user?.role === "buyer" ? user.buyerId : undefined;
  const me = (buyerId && snap?.buyers.find((b) => b.id === buyerId)) || (snap ? DEFAULT_SPOT : undefined);

  const all = useMemo(() => {
    if (!snap || !me) return [] as Deal[];
    return snap.batches.filter((b) => !b.terminal && b.status !== "tier2" && b.status !== "expired" && b.qtyRemaining > 0).map((b) => ({ ...b, km: haversineKm(me, b.supplier) }));
  }, [snap, me]);

  const deals = useMemo(
    () =>
      all
        .filter((b) => (cat === "all" || b.category === cat) && b.km <= maxKm && (!q || (b.item + b.supplier.name).toLowerCase().includes(q.toLowerCase())))
        .sort((a, b) => (sort === "near" ? a.km - b.km : sort === "ending" ? a.hoursLeft - b.hoursLeft : b.discountPct - a.discountPct)),
    [all, cat, sort, q, maxKm],
  );

  // Record a search once the buyer stops typing. Results ignore the category chip, so "nothing found" means nothing nearby.
  const term = q.trim();
  const found = useMemo(() => all.filter((b) => b.km <= maxKm && (b.item + b.supplier.name).toLowerCase().includes(term.toLowerCase())).length, [all, maxKm, term]);
  const tracksDemand = !user || user.role === "buyer";
  useEffect(() => {
    if (!tracksDemand || term.length < 3) return;
    const id = setTimeout(() => track({ kind: "search", text: term, results: found }), 1200);
    return () => clearTimeout(id);
  }, [term, found, tracksDemand]);

  const mine = buyerId ? (snap?.reservations ?? []).filter((r) => r.buyerId === buyerId) : [];
  const active = mine.filter((r) => r.status === "paid" || r.status === "pending_payment");
  const savedKg = mine.filter((r) => r.status === "collected").reduce((s, r) => s + (r.collectedQty ?? 0) * (r.batch?.unitKg ?? 0), 0);
  const payRes = mine.find((r) => r.id === payFor);
  const cats = CATEGORY_LIST.filter((c) => all.some((b) => b.category === c.key));
  const filterCount = (maxKm !== 20 ? 1 : 0) + (sort !== "near" ? 1 : 0);

  if (!snap || !me) return <div className="text-muted">Loading…</div>;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={`Deals near ${me.zone}`}
        title="Good food near you"
        right={
          buyerId ? (
            <Link href="/impact" className="text-sm text-muted hover:text-ink">
              You&apos;ve rescued <b className="num text-leaf">{savedKg.toFixed(1)} kg</b> of food →
            </Link>
          ) : null
        }
      />

      {active.length > 0 && <ActiveOrderBar r={active[0]} more={active.length - 1} now={snap.now} onOpen={() => (active[0].status === "pending_payment" ? setPayFor(active[0].id) : setOrders(true))} />}

      {/* Search + filters: one row */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input aria-label="Search" className="input !rounded-full !pl-10 !py-2.5" placeholder="Search tomatoes, bread…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button onClick={() => setFilters(true)} className="relative shrink-0 size-11 rounded-full border border-line bg-paper grid place-items-center hover:bg-cream" aria-label="Filters">
          <SlidersHorizontal size={17} />
          {filterCount > 0 && <span className="absolute -top-0.5 -right-0.5 size-4 rounded-full bg-leaf text-white text-[10px] grid place-items-center">{filterCount}</span>}
        </button>
        <button onClick={() => setView((v) => (v === "list" ? "map" : "list"))} className="shrink-0 size-11 rounded-full border border-line bg-paper grid place-items-center hover:bg-cream" aria-label={view === "list" ? "Show map" : "Show list"}>
          {view === "list" ? <MapIcon size={17} /> : <List size={17} />}
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
        {[{ key: "all" as const, label: "All", emoji: "" }, ...cats].map((c) => (
          <button key={c.key} onClick={() => setCat(c.key)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm border transition ${cat === c.key ? "bg-ink text-white border-ink" : "bg-paper border-line hover:bg-cream"}`}>
            {c.emoji ? `${c.emoji} ` : ""}
            {c.label}
          </button>
        ))}
      </div>

      <div className="text-xs text-muted">
        {deals.length} deal{deals.length === 1 ? "" : "s"} within {maxKm} km · {SORTS.find((s) => s.value === sort)!.label.toLowerCase()}
        {active.length === 0 && mine.length > 0 && (
          <button onClick={() => setOrders(true)} className="ml-2 text-leaf underline underline-offset-2">
            Past orders
          </button>
        )}
      </div>

      {view === "map" && (
        <LagosMap
          me={{ lat: me.lat, lng: me.lng, label: "You" }}
          radiusKm={maxKm}
          selected={selected}
          onSelect={setSelected}
          pins={deals.map((d) => ({ id: d.id, lat: d.supplier.lat, lng: d.supplier.lng, emoji: d.emoji, label: `${d.item} · ${naira(d.currentPrice)}`, tone: d.status === "critical" ? "tomato" : "leaf" }))}
        />
      )}

      {deals.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-3xl">🧺</div>
          <div className="font-medium mt-2">{term ? `No ${term} near you right now` : "No deals match"}</div>
          <p className="text-sm text-muted">{term ? "We've told sellers nearby that people are looking for it." : "Try another category or a wider distance."}</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(view === "map" && selected ? deals.filter((d) => d.id === selected) : deals).map((d) => (
            <DealCard
              key={d.id}
              d={d}
              onReserve={() => {
                if (tracksDemand) track({ kind: "view", batchId: d.id });
                if (buyerId) setReserveFor(d);
                else setLoginPrompt(true);
              }}
              highlight={d.id === selected}
            />
          ))}
        </div>
      )}

      <Sheet open={filters} onClose={() => setFilters(false)} title="Filters">
        <div className="space-y-6 pb-2">
          <div>
            <div className="flex justify-between text-sm mb-2">
              <span className="font-medium">Distance</span>
              <span className="num text-muted">Within {maxKm} km</span>
            </div>
            <input type="range" min={2} max={30} value={maxKm} onChange={(e) => setMaxKm(+e.target.value)} className="w-full accent-leaf" />
          </div>
          <div>
            <div className="text-sm font-medium mb-2">Sort by</div>
            <div className="grid gap-2">
              {SORTS.map((s) => (
                <button key={s.value} onClick={() => setSort(s.value)} className={`rounded-xl border px-4 py-3 text-left text-sm ${sort === s.value ? "border-leaf bg-leaf-soft font-medium" : "border-line"}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              className="btn-ghost flex-1"
              onClick={() => {
                setMaxKm(20);
                setSort("near");
              }}
            >
              Reset
            </button>
            <button className="btn-primary flex-1" onClick={() => setFilters(false)}>
              Show {deals.length} deals
            </button>
          </div>
        </div>
      </Sheet>

      <Sheet open={orders} onClose={() => setOrders(false)} title="My orders">
        <div className="space-y-2 pb-2">
          {mine.map((r) => (
            <OrderRow key={r.id} r={r} now={snap.now} onPay={() => setPayFor(r.id)} onCancel={() => act("cancel", { reservationId: r.id })} />
          ))}
        </div>
      </Sheet>

      <Sheet open={loginPrompt} onClose={() => setLoginPrompt(false)} title={user ? "Reserving is for buyer accounts" : "Log in to reserve"}>
        <div className="pb-2 space-y-4">
          <p className="text-sm text-muted">
            {user
              ? "You're signed in as a " + (user.role === "seller" ? "seller" : user.role === "farm" ? "farm" : "team member") + ". Log out and use a buyer account to reserve food."
              : "Create a free account to reserve food, pay safely and get a pickup code. It takes under a minute."}
          </p>
          {!user && (
            <div className="grid gap-2">
              <Link href="/signup" className="btn-primary !py-3 !rounded-full">
                Create a free account
              </Link>
              <Link href="/login?next=/market" className="btn-ghost !py-3 !rounded-full">
                I already have an account
              </Link>
            </div>
          )}
        </div>
      </Sheet>

      {reserveFor && buyerId && (
        <ReserveSheet
          buyerId={buyerId}
          d={reserveFor}
          onClose={() => setReserveFor(null)}
          onReserved={(id) => {
            setReserveFor(null);
            setPayFor(id);
          }}
        />
      )}
      {payRes && <PaySheet r={payRes} now={snap.now} onClose={() => setPayFor(null)} />}
    </div>
  );
}

function ActiveOrderBar({ r, more, now, onOpen }: { r: Res; more: number; now: number; onOpen: () => void }) {
  const paying = r.status === "pending_payment";
  return (
    <button onClick={onOpen} className={`w-full text-left rounded-2xl p-3.5 flex items-center gap-3 ${paying ? "bg-amber-soft border border-amber/30" : "bg-leaf text-white"}`}>
      <Thumb photo={r.batch?.photo} emoji={r.batch?.emoji ?? "🧺"} size={40} />
      <div className="flex-1 min-w-0">
        <div className={`text-xs ${paying ? "text-[#8a5a12]" : "text-white/75"}`}>{paying ? `Finish paying · ${Math.max(0, Math.ceil((r.holdExpiresAt - now) / 60000))} min left` : `Ready to collect by ${r.batch ? clock(r.batch.deadline) : ""}`}</div>
        <div className="font-medium truncate">
          {r.qty} × {r.batch?.item}
          {more > 0 && <span className="opacity-70"> +{more} more</span>}
        </div>
      </div>
      {paying ? (
        <span className="btn-primary !py-1.5">Pay</span>
      ) : (
        <span className="text-right shrink-0">
          <span className="block text-[10px] text-white/70">Code</span>
          <span className="font-mono text-lg tracking-[.2em]">{r.pickupCode}</span>
        </span>
      )}
      <ChevronRight size={18} className="shrink-0 opacity-60" />
    </button>
  );
}

const TINT: Record<CategoryKey, string> = {
  bread: "bg-amber-soft",
  pastry: "bg-amber-soft",
  tomato: "bg-tomato-soft",
  vegetables: "bg-leaf-soft",
  fruit: "bg-[#fbf1c8]",
  prepared_meal: "bg-plum-soft",
  dairy: "bg-sky-soft",
  meat: "bg-tomato-soft",
  fish: "bg-sky-soft",
  packaged: "bg-cream",
};

function DealCard({ d, onReserve, highlight }: { d: Deal; onReserve: () => void; highlight?: boolean }) {
  const n = note(d);
  return (
    <article className={`card overflow-hidden flex sm:flex-col min-w-0 transition hover:-translate-y-0.5 hover:shadow-[0_14px_32px_-18px_rgba(27,42,33,.35)] ${highlight ? "ring-2 ring-leaf" : ""}`}>
      <div className={`relative w-28 shrink-0 sm:w-auto sm:h-32 grid place-items-center ${TINT[d.category]}`}>
        {d.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.photo} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="text-4xl sm:text-6xl drop-shadow-sm" aria-hidden>
            {d.emoji}
          </span>
        )}
        <span className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 rounded-full bg-tomato text-white text-xs font-semibold px-2 sm:px-2.5 py-0.5 sm:py-1 num shadow-sm">−{d.discountPct}%</span>
        <span className={`absolute bottom-2 left-2 sm:bottom-auto sm:left-auto sm:top-2.5 sm:right-2.5 chip !px-2 sm:!px-2.5 shadow-sm ${urgency(d)}`}>{timeLeft(d.hoursLeft)}</span>
      </div>
      <div className="p-3.5 sm:p-4 flex flex-col gap-2 flex-1 min-w-0">
        <div className="min-w-0">
          <h3 className="font-medium leading-snug line-clamp-2">{d.item}</h3>
          <div className="text-xs text-muted flex items-center gap-1 mt-0.5 min-w-0">
            <span className="truncate">{d.supplier.name.split(" · ")[0]}</span>
            {d.supplier.verified && <BadgeCheck size={13} className="text-leaf shrink-0" />}
            <span className="shrink-0 num">· {d.km.toFixed(1)} km</span>
          </div>
          {n && <div className="text-xs text-muted mt-1 truncate">{n}</div>}
        </div>
        <div className="flex items-end justify-between gap-3 mt-auto pt-1">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="num font-display text-xl sm:text-2xl leading-none text-ink">{naira(d.currentPrice)}</span>
              <span className="num text-xs text-muted line-through hidden min-[400px]:inline sm:inline">{naira(d.originalPrice)}</span>
            </div>
            <div className="text-xs text-muted mt-1 num">{units(d.qtyRemaining, d.unit)} left</div>
          </div>
          <button onClick={onReserve} className="btn-primary !rounded-full !px-4 sm:!px-5">
            Reserve
          </button>
        </div>
      </div>
    </article>
  );
}

function ReserveSheet({ d, buyerId, onClose, onReserved }: { d: Deal; buyerId: string; onClose: () => void; onReserved: (id: string) => void }) {
  const { act } = useStore();
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} title="Reserve">
      <div className="flex gap-3 items-center">
        <Thumb photo={d.photo} emoji={d.emoji} size={52} />
        <div className="min-w-0">
          <div className="font-medium leading-snug">{d.item}</div>
          <div className="text-sm text-muted truncate">
            {d.supplier.name} · {d.km.toFixed(1)} km
          </div>
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between rounded-2xl border border-line p-3">
        <span className="text-sm">How many?</span>
        <div className="flex items-center gap-3">
          <button className="size-9 rounded-full border border-line grid place-items-center disabled:opacity-40" disabled={qty <= 1} onClick={() => setQty((q) => q - 1)} aria-label="Less">
            <Minus size={15} />
          </button>
          <span className="num w-6 text-center text-lg font-medium">{qty}</span>
          <button className="size-9 rounded-full border border-line grid place-items-center disabled:opacity-40" disabled={qty >= d.qtyRemaining} onClick={() => setQty((q) => q + 1)} aria-label="More">
            <Plus size={15} />
          </button>
        </div>
      </div>
      <div className="mt-3 px-1 text-sm space-y-1">
        <div className="flex justify-between">
          <span className="text-muted">Total</span>
          <span className="num font-semibold">{naira(qty * d.currentPrice)}</span>
        </div>
        <div className="flex justify-between text-leaf">
          <span>You save</span>
          <span className="num">{naira(qty * (d.originalPrice - d.currentPrice))}</span>
        </div>
      </div>
      <p className="text-xs text-muted mt-4">Collect by {clock(d.deadline)}. We hold it for 15 minutes while you pay. If you don&apos;t collect, you&apos;re refunded minus a small fee for the seller.</p>
      <button
        className="btn-primary w-full mt-4 !py-3 !rounded-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const out = await act<{ id: string }>("reserve", { batchId: d.id, buyerId, qty });
          setBusy(false);
          if (out.ok && out.result) onReserved(out.result.id);
        }}
      >
        {busy && <Loader2 size={15} className="animate-spin" />} Continue to pay {naira(qty * d.currentPrice)}
      </button>
    </Sheet>
  );
}

function PaySheet({ r, now, onClose }: { r: Res; now: number; onClose: () => void }) {
  const { act } = useStore();
  const [method, setMethod] = useState<"card" | "transfer" | "ussd">("card");
  const [busy, setBusy] = useState(false);
  const left = Math.max(0, r.holdExpiresAt - now);
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);

  if (r.status === "paid" || r.status === "collected")
    return (
      <Sheet open onClose={onClose} title="You're all set">
        <div className="text-center pb-2">
          <p className="text-sm text-muted">Show this code at {r.batch?.supplier.name}</p>
          <div className="mt-4 font-mono text-[2.5rem] tracking-[.3em] bg-cream border border-line rounded-2xl py-5">{r.pickupCode}</div>
          <p className="text-sm mt-4">
            {r.qty} × {r.batch?.item}
          </p>
          <p className="text-xs text-muted">Collect by {r.batch && clock(r.batch.deadline)}</p>
          <button className="btn-primary w-full mt-5 !py-3 !rounded-full" onClick={onClose}>
            Done
          </button>
        </div>
      </Sheet>
    );

  if (r.status === "released")
    return (
      <Sheet open onClose={onClose} title="Hold expired">
        <p className="text-sm text-muted pb-4">The 15-minute hold ran out, so the food went back on sale. Reserve again if it&apos;s still there.</p>
      </Sheet>
    );

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          Pay {naira(r.amount)}
          <span className={`num text-sm font-sans ${left < 120000 ? "text-tomato" : "text-muted"}`}>
            {mm}:{String(ss).padStart(2, "0")}
          </span>
        </span>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["card", "Card", CreditCard],
            ["transfer", "Transfer", Landmark],
            ["ussd", "USSD", Phone],
          ] as const
        ).map(([k, l, Icon]) => (
          <button key={k} onClick={() => setMethod(k)} className={`rounded-2xl border p-3 text-sm flex flex-col items-center gap-1 ${method === k ? "border-leaf bg-leaf-soft" : "border-line"}`}>
            <Icon size={18} />
            {l}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted rounded-xl bg-cream p-3">Demo checkout. No card or bank details are collected and no money moves. The pilot uses the payment gateway in test mode.</p>
      <button
        className="w-full mt-4 btn-primary !py-3 !rounded-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await new Promise((res) => setTimeout(res, 700));
          await act("pay", { reservationId: r.id, method });
          setBusy(false);
        }}
      >
        {busy && <Loader2 size={15} className="animate-spin" />} Pay {naira(r.amount)}
      </button>
      <p className="text-[11px] text-muted mt-2 mb-1 text-center">The seller is paid tonight. ReStocka keeps 8% ({naira(r.platformFee)}).</p>
    </Sheet>
  );
}

function OrderRow({ r, now, onPay, onCancel }: { r: Res; now: number; onPay: () => void; onCancel: () => void }) {
  const label: Record<Res["status"], [string, string]> = {
    pending_payment: ["Not paid yet", "bg-amber-soft text-[#8a5a12]"],
    paid: ["Ready to collect", "bg-leaf-soft text-leaf-dark"],
    collected: ["Collected", "bg-ink text-white"],
    released: ["Expired", "bg-[#eee] text-[#666]"],
    no_show: ["Missed · refunded", "bg-tomato-soft text-tomato"],
  };
  return (
    <div className="rounded-2xl border border-line p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm min-w-0">
          <div className="font-medium truncate">
            {r.qty} × {r.batch?.item}
          </div>
          <div className="text-xs text-muted truncate">{r.batch?.supplier.name}</div>
        </div>
        <span className={`chip ${label[r.status][1]}`}>{label[r.status][0]}</span>
      </div>
      {r.status === "paid" && (
        <div className="flex items-center justify-between rounded-xl bg-cream px-3 py-2">
          <span className="text-xs text-muted">Pickup code</span>
          <span className="font-mono text-lg tracking-[.3em]">{r.pickupCode}</span>
        </div>
      )}
      {r.status === "pending_payment" && (
        <div className="flex gap-2">
          <button className="btn-primary flex-1" onClick={onPay}>
            Pay · {Math.max(0, Math.ceil((r.holdExpiresAt - now) / 60000))} min left
          </button>
          <button className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
