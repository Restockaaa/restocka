"use client";

import { ArrowDownRight, ArrowUpRight, Eye, Lightbulb, MapPin, Search, SearchX, ShoppingBag } from "lucide-react";
import type { DemandInsights } from "@/lib/demand";

/** Demand Insights: what buyers near a seller search for, open and buy, and what they can't find. */
export function DemandPanel({ d }: { d: DemandInsights }) {
  const top = d.wanted[0]?.score || 1;
  const where = d.scope === "near" ? `within ${d.radiusKm} km of you` : "across the pilot";
  return (
    <section className="card p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-xl leading-tight">What buyers want</h2>
          <p className="text-sm text-muted">
            Searches, deals opened and purchases {where}, last {d.windowDays} days.
          </p>
        </div>
        {d.includesSample && <span className="chip bg-amber-soft text-[#8a5a12]">Includes sample demo activity</span>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat icon={Search} label="Searches" value={d.totals.searches} />
        <Stat icon={SearchX} label="Found nothing" value={d.totals.unmet} tone="tomato" sub={d.totals.searches ? `${Math.round((d.totals.unmet / d.totals.searches) * 100)}% of searches` : undefined} />
        {d.funnel ? (
          <>
            <Stat icon={Eye} label="Your deals opened" value={d.funnel.views} />
            <Stat icon={ShoppingBag} label="Your orders" value={d.funnel.orders} tone="leaf" />
          </>
        ) : (
          <>
            <Stat icon={Eye} label="Deals opened" value={d.totals.views} />
            <Stat icon={ShoppingBag} label="People searching" value={d.totals.people} tone="leaf" />
          </>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="min-w-0">
          <h3 className="text-sm font-medium mb-3">Most wanted</h3>
          {d.wanted.length === 0 ? (
            <p className="text-sm text-muted">No buyer activity yet.</p>
          ) : (
            <ol className="space-y-3">
              {d.wanted.map((w, i) => (
                <li key={w.term} className="min-w-0" title={`${w.searches} searches · ${w.views} deals opened · ${w.bought} bought`}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="num w-4 text-right text-xs text-muted">{i + 1}</span>
                      <span aria-hidden>{w.emoji}</span>
                      <span className="truncate">{w.term}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0 text-xs text-muted">
                      <span className="num hidden sm:inline">{w.searches} searches</span>
                      {w.trendPct !== null && w.trendPct !== 0 && (
                        <span className={`num inline-flex items-center ${w.trendPct > 0 ? "text-leaf" : "text-tomato"}`}>
                          {w.trendPct > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                          {Math.abs(w.trendPct)}%
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="ml-6 mt-1.5 h-2 rounded-full bg-cream overflow-hidden">
                    <div className="h-full rounded-full bg-leaf" style={{ width: `${Math.max(4, (w.score / top) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="text-[11px] text-muted mt-3">Ranked by searches, deals opened (×1.5) and purchases (×3). Arrows compare with the week before.</p>
        </div>

        <div className="min-w-0">
          <h3 className="text-sm font-medium mb-3">Searched for, but nobody had it</h3>
          {d.unmet.length === 0 ? (
            <p className="text-sm text-muted">Buyers found what they searched for this week.</p>
          ) : (
            <ul className="divide-y divide-line rounded-2xl border border-line overflow-hidden">
              {d.unmet.map((u) => (
                <li key={u.term} className="flex items-center gap-3 p-3 bg-paper">
                  <span className="size-9 shrink-0 rounded-full bg-tomato-soft grid place-items-center text-lg" aria-hidden>
                    {u.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm truncate">{u.term}</div>
                    <div className="text-xs text-muted flex items-center gap-1 min-w-0">
                      <MapPin size={11} className="shrink-0" />
                      <span className="truncate">{u.zones.join(", ")}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num font-display text-lg leading-none">{u.count}</div>
                    <div className="text-[10px] text-muted">searches</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {d.recommendations.length > 0 && (
        <div>
          <h3 className="text-sm font-medium mb-2">What you could list</h3>
          <div className="grid md:grid-cols-3 gap-2">
            {d.recommendations.map((r) => (
              <div key={r.kind + r.term} className="rounded-2xl bg-leaf-soft border border-leaf/15 p-3.5 min-w-0">
                <div className="flex items-center gap-2 font-medium text-sm text-leaf-dark">
                  <Lightbulb size={15} className="shrink-0" />
                  <span className="truncate">
                    {r.emoji} {r.title}
                  </span>
                </div>
                <p className="text-xs text-ink/75 leading-snug mt-1">{r.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Stat({ icon: Icon, label, value, sub, tone }: { icon: typeof Search; label: string; value: number; sub?: string; tone?: "leaf" | "tomato" }) {
  const color = tone === "leaf" ? "text-leaf" : tone === "tomato" ? "text-tomato" : "text-ink";
  return (
    <div className="rounded-2xl bg-cream/70 border border-line p-3 min-w-0">
      <div className="text-xs text-muted flex items-center gap-1.5 min-w-0">
        <Icon size={13} className="shrink-0" />
        <span className="truncate">{label}</span>
      </div>
      <div className={`num font-display text-2xl leading-tight mt-0.5 ${color}`}>{value.toLocaleString()}</div>
      {sub && <div className="text-[11px] text-muted truncate">{sub}</div>}
    </div>
  );
}
