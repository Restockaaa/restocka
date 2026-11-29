"use client";

import { ChevronDown, Download, Lightbulb } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AdvisorCard } from "@/components/advisor-card";
import { DemandPanel } from "@/components/demand-panel";
import { useStore } from "@/components/store-provider";
import { DAY_FULL, KpiCard, PageHeader, PersonaSelect, naira } from "@/components/ui";
import type { Kpi, RecoveryBreakdown, SkuForecast, WeeklyRow } from "@/lib/analytics";
import type { DemandInsights } from "@/lib/demand";

interface Analytics {
  now: number;
  hasHistory: boolean;
  kpis: Kpi[];
  weekly: WeeklyRow[];
  outcomes: { name: string; kg: number }[];
  categories: { name: string; kg: number; emoji: string }[];
  forecasts: SkuForecast[];
  demand: DemandInsights;
  recovery: RecoveryBreakdown;
}

// Validated categorical trio (light surface): Tier 1, Tier 2, landfill.
const C = { t1: "#2f8a5a", t2: "#7a5aa0", bin: "#d9643a", pred: "#1b2a21", grid: "#ece5d6", axis: "#7c8a7f" };
const axis = { fontSize: 11, fill: C.axis };
const tip = { borderRadius: 12, border: "1px solid #e7dfcf", fontSize: 12 };

export default function InsightsPage() {
  const { snap, me } = useStore();
  const isAdmin = me?.role === "admin";
  const [supplier, setSupplier] = useState("all");
  const [data, setData] = useState<Analytics | null>(null);
  const [sku, setSku] = useState(0);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("supplier");
    if (p) setSupplier(p);
  }, []);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(isAdmin ? `/api/analytics?supplier=${supplier}` : "/api/analytics")
        .then((r) => r.json())
        .then((j) => live && !j.error && setData(j));
    load();
    const id = setInterval(load, 5000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [supplier, isAdmin]);
  useEffect(() => setSku(0), [supplier]);

  const f = data?.forecasts[sku];
  const supName = (id: string) => snap?.suppliers.find((s) => s.id === id)?.name ?? id;
  const firstFuture = f?.series.find((p) => p.future)?.label;
  const lastFuture = f?.series[f.series.length - 1]?.label;
  const tips = (data?.forecasts ?? []).filter((x) => x.insight).sort((a, b) => b.insight!.savingsMonthly - a.insight!.savingsMonthly);
  const kpi = (key: string) => data?.kpis.find((x) => x.key === key);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isAdmin ? "Pilot dashboard · ReStocka team" : (me?.supplier?.name ?? "Insights")}
        title={isAdmin ? "Across the pilot" : "Stock smarter. Waste less."}
        right={
          <div className="flex items-center gap-2 max-w-full">
            {isAdmin && (
              <PersonaSelect
                label="Showing"
                value={supplier}
                onChange={setSupplier}
                options={[{ value: "all", label: "All sellers" }, ...(snap?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))]}
              />
            )}
            <a href={isAdmin ? `/api/export?supplier=${supplier}` : "/api/export"} className="shrink-0 size-9 rounded-full border border-line bg-paper grid place-items-center hover:bg-cream" title="Download impact data (CSV)" aria-label="Download impact data as CSV">
              <Download size={15} />
            </a>
          </div>
        }
      />

      {(me?.role === "seller" || (isAdmin && supplier !== "all")) && <AdvisorCard supplierId={isAdmin ? supplier : undefined} key={supplier} />}

      {!data ? (
        <div className="text-muted">Loading…</div>
      ) : !data.hasHistory && !isAdmin ? (
        <div className="card p-8 sm:p-10 text-center">
          <div className="text-4xl">📈</div>
          <h2 className="font-display text-xl mt-3">Your insights start with your first sale</h2>
          <p className="text-sm text-muted max-w-md mx-auto mt-1">
            Every batch you list adds to your record. After your first day you&apos;ll see money recovered and food saved. After two weeks we can predict your leftovers and tell you which days to make less.
          </p>
          <Link href="/sell" className="btn-primary !rounded-full mt-5">
            List today&apos;s surplus
          </Link>
        </div>
      ) : null}
      {data && !data.hasHistory && !isAdmin && <DemandPanel d={data.demand} />}
      {!data || (!data.hasHistory && !isAdmin) ? null : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {["kg", "ngn", "co2", "sell"].map((key) => {
              const k = kpi(key)!;
              return <KpiCard {...k} key={k.key} tone={k.key === "ngn" ? "ink" : "leaf"} />;
            })}
          </div>

          <DemandPanel d={data.demand} />

          {isAdmin && supplier === "all" && tips[0] && (
            <div className="rounded-2xl bg-leaf text-white p-4 sm:p-5 flex gap-3.5">
              <span className="size-10 shrink-0 rounded-full bg-white/15 grid place-items-center">
                <Lightbulb size={19} />
              </span>
              <div className="min-w-0">
                <div className="text-xs text-white/70">Top recommendation · {supName(tips[0].supplierId)}</div>
                <div className="font-display text-lg sm:text-xl leading-snug mt-0.5">
                  Make {tips[0].insight!.cutPct}% less {tips[0].sku.toLowerCase()} on {DAY_FULL[tips[0].insight!.day]}.
                </div>
                <div className="text-sm text-white/85 mt-1">
                  Saves about <b className="num">{naira(tips[0].insight!.savingsMonthly)}</b> a month. You average {tips[0].dow.find((d) => d.day === tips[0].insight!.day)?.surplus} unsold that day.
                </div>
                {tips.length > 1 && (
                  <details className="mt-2 group">
                    <summary className="text-xs text-white/80 cursor-pointer list-none inline-flex items-center gap-1 hover:text-white">
                      <ChevronDown size={13} className="group-open:rotate-180 transition" /> {tips.length - 1} more
                    </summary>
                    <ul className="mt-2 space-y-1.5 text-sm text-white/90">
                      {tips.slice(1).map((x) => (
                        <li key={x.supplierId + x.sku}>
                          {supName(x.supplierId).split(" · ")[1] ?? supName(x.supplierId)}: {x.insight!.cutPct}% less {x.sku.toLowerCase()} on {DAY_FULL[x.insight!.day]}, saves <span className="num">{naira(x.insight!.savingsMonthly)}</span>/month
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          )}

          {f ? (
            <div className="grid lg:grid-cols-3 gap-5">
              <section className="card p-4 sm:p-5 lg:col-span-2 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg leading-tight">Unsold each day</h2>
                    <p className="text-sm text-muted">What was left over, what we predicted, and the next 7 days.</p>
                  </div>
                  {data.forecasts.length > 1 && (
                    <select aria-label="Product" className="input !w-auto max-w-full sm:max-w-60 !py-1.5 !rounded-full text-xs" value={sku} onChange={(e) => setSku(+e.target.value)}>
                      {data.forecasts.map((x, i) => (
                        <option key={i} value={i}>
                          {x.sku} · {supName(x.supplierId).split(" · ")[1] ?? ""}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="h-64 sm:h-80 mt-3">
                  <ResponsiveContainer>
                    <ComposedChart data={f.series} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={C.grid} />
                      <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: C.grid }} interval="preserveStartEnd" minTickGap={24} />
                      <YAxis tick={axis} tickLine={false} axisLine={false} width={40} />
                      {firstFuture && <ReferenceArea x1={firstFuture} x2={lastFuture} fill="#e3a13a" fillOpacity={0.1} label={{ value: "Next 7 days", position: "insideTopRight", fill: "#8a5a12", fontSize: 11 }} />}
                      <Tooltip contentStyle={tip} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar isAnimationActive={false} dataKey="actual" name="Unsold" fill={C.t1} radius={[4, 4, 0, 0]} barSize={10} />
                      <Line isAnimationActive={false} dataKey="predicted" name="Predicted" stroke={C.pred} strokeWidth={2} dot={{ r: 2.5 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
                  <span>
                    Next 7 days: <b className="text-ink num">{f.next7Total}</b> expected unsold
                  </span>
                  <span>
                    Forecast error: <b className="text-ink num">{Math.round(f.mape * 100)}%</b> <span className="text-xs">(demo data)</span>
                  </span>
                  <span>
                    Unsold rate: <b className="text-ink num">{(f.surplusRate * 100).toFixed(1)}%</b>
                  </span>
                </div>
              </section>

              <section className="card p-4 sm:p-5 min-w-0">
                <h2 className="font-display text-lg leading-tight">Plan for the week</h2>
                <p className="text-sm text-muted">Average unsold by day, and how much to make next week.</p>
                <div className="h-36 mt-3">
                  <ResponsiveContainer>
                    <BarChart data={f.dow} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <XAxis dataKey="day" tick={axis} tickLine={false} axisLine={{ stroke: C.grid }} />
                      <YAxis tick={axis} tickLine={false} axisLine={false} width={30} />
                      <Tooltip cursor={{ fill: "#f4efe4" }} contentStyle={tip} />
                      <Bar isAnimationActive={false} dataKey="surplus" name="Avg unsold" radius={[4, 4, 0, 0]} fill={C.t1} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <table className="w-full text-sm mt-3">
                  <thead>
                    <tr className="text-[11px] text-muted">
                      <th className="text-left font-normal pb-1">Day</th>
                      <th className="text-right font-normal pb-1">You make</th>
                      <th className="text-right font-normal pb-1">Make</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.dow.map((d) => {
                      // Same rule as Tomorrow's plan: make the usual amount minus ~70% of the forecast leftover for that day.
                      const next = f.series.find((p) => p.future && p.label.startsWith(d.day));
                      const cut = next ? Math.round(next.predicted * 0.7) : 0;
                      return (
                        <tr key={d.day} className={`border-t border-line/70 ${cut >= 3 ? "text-leaf font-semibold" : ""}`}>
                          <td className="py-1">{d.day}</td>
                          <td className="py-1 text-right num">{d.produced}</td>
                          <td className="py-1 text-right num">{cut >= 3 ? `${d.produced - cut} ↓` : d.produced}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            </div>
          ) : (
            <div className="card p-8 text-center text-sm text-muted">No production history for this seller yet. Forecasts start after 2 weeks of logged batches.</div>
          )}

          <RecoverySection data={data} />

          <details className="group card p-4 sm:p-5">
            <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
              <span className="font-display text-lg">More numbers</span>
              <ChevronDown size={18} className="text-muted group-open:rotate-180 transition" />
            </summary>
            <div className="grid sm:grid-cols-3 gap-3 mt-4">
              {["meals", "binned", "noshow"].map((key) => {
                const k = kpi(key)!;
                return <KpiCard {...k} key={k.key} size="sm" tone={k.key === "meals" ? "leaf" : "tomato"} />;
              })}
            </div>
            <div className="grid sm:grid-cols-2 gap-6 mt-5">
              <div>
                <div className="text-xs font-medium text-muted mb-2">Saved, by food type (kg)</div>
                <ul className="space-y-2.5">
                  {data.categories.map((c) => (
                    <li key={c.name} className="text-sm">
                      <div className="flex justify-between mb-1">
                        <span>
                          {c.emoji} {c.name}
                        </span>
                        <span className="num text-muted">{c.kg.toLocaleString()}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-cream overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${(c.kg / (data.categories[0]?.kg || 1)) * 100}%`, background: C.t1 }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-xs font-medium text-muted mb-2">Outcomes, last 28 days (kg)</div>
                <table className="w-full text-sm">
                  <tbody>
                    {data.outcomes.map((o) => (
                      <tr key={o.name} className="border-b border-line/60 last:border-0">
                        <td className="py-1.5 capitalize">{o.name}</td>
                        <td className="py-1.5 text-right num">{o.kg.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-xs text-muted mt-4">Every number comes from the batch event log. Tap ⓘ on a card to see the formula.</p>
          </details>
        </>
      )}
    </div>
  );
}

function WeeklyDelta({ weekly }: { weekly: WeeklyRow[] }) {
  if (weekly.length < 4) return null;
  const share = (w: WeeklyRow) => w.binned / Math.max(1, w.tier1 + w.tier2 + w.binned);
  const first = (share(weekly[0]) + share(weekly[1])) / 2;
  const last = (share(weekly[weekly.length - 1]) + share(weekly[weekly.length - 2])) / 2;
  const drop = first ? (first - last) / first : 0;
  return (
    <p className="text-sm mt-3">
      Food thrown away fell from <b className="num">{Math.round(first * 100)}%</b> to <b className="num">{Math.round(last * 100)}%</b> of what was left over, <b className="text-leaf num">{Math.round(drop * 100)}% less</b> in four weeks.
    </p>
  );
}

function RecoverySection({ data }: { data: Analytics }) {
  const r = data.recovery;
  const parts = [
    { key: "people", label: "Eaten by people", sub: "sold or donated", kg: r.people.kg, pct: r.people.pct, color: C.t1 },
    { key: "recovered", label: "Recovered", sub: "animal feed & compost", kg: r.recovered.kg, pct: r.recovered.pct, color: C.t2 },
    { key: "binned", label: "Thrown away", sub: "landfill", kg: r.binned.kg, pct: r.binned.pct, color: C.bin },
  ];
  return (
    <section className="card p-4 sm:p-6">
      <h2 className="font-display text-xl leading-tight">Where unsold food went</h2>
      <p className="text-sm text-muted">People first, then animals and compost. Food recovered is counted apart from food sold.</p>

      <div className="mt-4 flex h-3 rounded-full overflow-hidden gap-[2px] bg-paper" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round(p.pct * 100)}%`).join(", ")}>
        {parts.map((p) => (p.pct > 0 ? <div key={p.key} style={{ width: `${p.pct * 100}%`, background: p.color }} className="first:rounded-l-full last:rounded-r-full" /> : null))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {parts.map((p) => (
          <div key={p.key} className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-muted min-w-0">
              <span className="size-2.5 rounded-sm shrink-0" style={{ background: p.color }} />
              <span className="truncate">{p.label}</span>
            </div>
            <div className="num font-display text-lg sm:text-2xl leading-tight">{Math.round(p.pct * 100)}%</div>
            <div className="text-[11px] text-muted leading-snug">
              <span className="num">{p.kg.toLocaleString()} kg</span>
              <span className="hidden sm:inline"> · {p.sub}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="h-56 mt-5">
        <ResponsiveContainer>
          <BarChart data={data.weekly} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="week" tick={axis} tickLine={false} axisLine={{ stroke: C.grid }} />
            <YAxis tick={axis} tickLine={false} axisLine={false} width={48} />
            <Tooltip cursor={{ fill: "#f4efe4" }} contentStyle={tip} formatter={(v) => `${Number(v).toLocaleString()} kg`} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar isAnimationActive={false} dataKey="tier1" name="Eaten by people" stackId="a" fill={C.t1} stroke="#fffdf8" strokeWidth={2} />
            <Bar isAnimationActive={false} dataKey="tier2" name="Feed & compost" stackId="a" fill={C.t2} stroke="#fffdf8" strokeWidth={2} />
            <Bar isAnimationActive={false} dataKey="binned" name="Thrown away" stackId="a" fill={C.bin} stroke="#fffdf8" strokeWidth={2} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <WeeklyDelta weekly={data.weekly} />

      <div className="mt-5">
        <div className="hidden sm:grid grid-cols-[1.4fr_repeat(4,1fr)] gap-2 text-[11px] text-muted pb-2">
          <span>Recovery route</span>
          <span className="text-right">Total</span>
          <span className="text-right">Confirmed by receiver</span>
          <span className="text-right">Reported by seller</span>
          <span className="text-right">Earned</span>
        </div>
        <ul className="divide-y divide-line/70 border-t border-line/70">
          {r.routes.map((x) => (
            <li key={x.key} className="py-2.5 text-sm grid grid-cols-[1fr_auto] sm:grid-cols-[1.4fr_repeat(4,1fr)] gap-x-2 gap-y-0.5">
              <span className="font-medium sm:font-normal">{x.label}</span>
              <span className="text-right num">{x.kg.toLocaleString()} kg</span>
              <span className="sm:text-right num text-leaf text-xs sm:text-sm col-span-2 sm:col-span-1">
                {x.confirmedKg.toLocaleString()} kg<span className="sm:hidden text-muted"> confirmed · {x.reportedKg.toLocaleString()} kg reported{x.ngn ? ` · ${naira(x.ngn)} earned` : ""}</span>
              </span>
              <span className="hidden sm:block text-right num text-muted">{x.reportedKg.toLocaleString()} kg</span>
              <span className="hidden sm:block text-right num">{x.ngn ? naira(x.ngn) : "—"}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-[11px] text-muted mt-2">Confirmed: the farm or processor collected it with a pickup code. Reported: the seller logged it after closing.</p>
    </section>
  );
}
