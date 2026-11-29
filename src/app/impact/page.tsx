"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useStore } from "@/components/store-provider";
import { PageHeader, naira } from "@/components/ui";

interface Impact {
  role: "buyer" | "farm";
  totals: { kg: number; saved: number; spent: number; co2: number; meals: number; orders: number; sellers: number };
  feedPricePerKg?: number;
  weeks: { week: string; kg: number }[];
  orders: { id: string; item: string; emoji: string; seller: string; qty: number; unit: string; kg: number; paid: number; saved?: number; status: string; at: number }[];
}

const STATUS: Record<string, [string, string]> = {
  collected: ["Collected", "bg-leaf-soft text-leaf-dark"],
  paid: ["Ready to collect", "bg-amber-soft text-[#8a5a12]"],
  pending_payment: ["Not paid", "bg-amber-soft text-[#8a5a12]"],
  released: ["Expired", "bg-[#eee] text-[#666]"],
  no_show: ["Missed", "bg-tomato-soft text-tomato"],
};

function Stat({ label, value, sub, tone = "ink" }: { label: string; value: string; sub?: string; tone?: "leaf" | "ink" }) {
  return (
    <div className="card p-4 sm:p-5 min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num font-display text-[clamp(1.6rem,3vw,2.25rem)] leading-tight mt-1 truncate ${tone === "leaf" ? "text-leaf" : "text-ink"}`}>{value}</div>
      {sub && <div className="text-xs text-muted mt-1 leading-snug">{sub}</div>}
    </div>
  );
}

export default function ImpactPage() {
  const { me, snap } = useStore();
  const [data, setData] = useState<Impact | null>(null);
  const reservationsKey = snap?.reservations.filter((r) => r.buyerId === me?.buyerId).map((r) => r.id + r.status).join() ?? "";

  useEffect(() => {
    fetch("/api/impact")
      .then((r) => r.json())
      .then((j) => !j.error && setData(j));
  }, [reservationsKey]);

  if (!me || !data) return <div className="text-muted">Loading…</div>;
  const farm = data.role === "farm";
  const t = data.totals;
  const empty = t.orders === 0;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={farm ? "My savings" : "My impact"} title={farm ? "What surplus saves your farm" : `${me.name.split(" ")[0]}, here's what you've rescued`} />

      {empty ? (
        <div className="card p-8 sm:p-10 text-center">
          <div className="text-4xl">{farm ? "🌾" : "🧺"}</div>
          <h2 className="font-display text-xl mt-3">{farm ? "Your first delivery will show here" : "Your first rescue will show here"}</h2>
          <p className="text-sm text-muted max-w-sm mx-auto mt-1">
            {farm ? "Accept an offer and collect it. We'll track the kilos you receive and how much you save compared with buying feed." : "Reserve a deal and collect it. We'll track the food you save from the bin, the money you keep and the CO₂ you avoid."}
          </p>
          <Link href={farm ? "/farm" : "/market"} className="btn-primary !rounded-full mt-5">
            {farm ? "See offers" : "Find deals near you"}
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {farm ? (
              <>
                <Stat label="Feed received" value={`${t.kg.toLocaleString()} kg`} sub={`${t.orders} ${t.orders === 1 ? "delivery" : "deliveries"} from ${t.sellers} ${t.sellers === 1 ? "seller" : "sellers"}`} tone="leaf" />
                <Stat label="Saved vs buying feed" value={naira(t.saved)} sub={`Compared with ${naira(data.feedPricePerKg ?? 0)}/kg commercial feed (estimate)`} />
                <Stat label="You paid" value={naira(t.spent)} sub="Invoiced weekly" />
                <Stat label="Kept out of landfill" value={`${t.kg.toLocaleString()} kg`} sub={`About ${t.co2.toLocaleString()} kg CO₂e avoided`} />
              </>
            ) : (
              <>
                <Stat label="Food rescued" value={`${t.kg.toLocaleString()} kg`} sub={`${t.orders} ${t.orders === 1 ? "order" : "orders"} from ${t.sellers} ${t.sellers === 1 ? "seller" : "sellers"}`} tone="leaf" />
                <Stat label="Money saved" value={naira(t.saved)} sub={`You paid ${naira(t.spent)}`} />
                <Stat label="Meals' worth" value={t.meals.toLocaleString()} sub="At about 420 g per meal" />
                <Stat label="CO₂e avoided" value={`${t.co2.toLocaleString()} kg`} sub="Emissions food waste would have caused" />
              </>
            )}
          </div>

          <section className="card p-4 sm:p-5">
            <h2 className="font-display text-lg leading-tight">{farm ? "Kilos received per week" : "Kilos rescued per week"}</h2>
            <p className="text-sm text-muted">Last six weeks</p>
            <div className="h-52 mt-3">
              <ResponsiveContainer>
                <BarChart data={data.weeks} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#ece5d6" />
                  <XAxis dataKey="week" tick={{ fontSize: 11, fill: "#7c8a7f" }} tickLine={false} axisLine={{ stroke: "#ece5d6" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#7c8a7f" }} tickLine={false} axisLine={false} width={36} />
                  <Tooltip cursor={{ fill: "#f4efe4" }} contentStyle={{ borderRadius: 12, border: "1px solid #e7dfcf", fontSize: 12 }} formatter={(v) => [`${v} kg`, farm ? "Received" : "Rescued"]} />
                  <Bar dataKey="kg" fill={farm ? "#7a5aa0" : "#2f8a5a"} radius={[4, 4, 0, 0]} barSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}

      {data.orders.length > 0 && (
        <section>
          <h2 className="font-display text-lg mb-2">{farm ? "Deliveries" : "Order history"}</h2>
          <ul className="card divide-y divide-line">
            {data.orders.map((o) => {
              const [label, cls] = STATUS[o.status] ?? [o.status, "bg-cream"];
              return (
                <li key={o.id} className="p-3.5 flex items-center gap-3">
                  <span className="size-10 shrink-0 rounded-xl bg-cream border border-line grid place-items-center text-xl">{o.emoji}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium leading-snug">{farm ? `${o.kg} kg · ${o.item}` : `${o.qty} × ${o.item}`}</div>
                    <div className="text-xs text-muted leading-snug">
                      {o.seller.split(" · ")[0]} · {new Date(o.at).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-sm font-medium">{naira(o.paid)}</div>
                    {o.saved ? <div className="num text-[11px] text-leaf">saved {naira(o.saved)}</div> : <span className={`chip mt-0.5 ${cls}`}>{label}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
