"use client";

import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/site-shell";
import { naira } from "@/components/ui";
import { useCredit } from "@/components/use-credit";

const TYPE_LABEL: Record<string, string> = { bakery: "Bakery", market_trader: "Market trader", supermarket: "Supermarket", restaurant: "Restaurant" };

/** A printable record a seller can hand to a lender. "Print" saves it as a PDF on any phone or computer. */
export default function StatementPage() {
  const { data } = useCredit();
  if (!data) return <div className="card p-6 text-sm text-muted">Loading your statement…</div>;
  const s = data.score;
  const g = data.green;
  const sm = data.summary;
  const date = new Date(data.asOf).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/finance" className="text-sm text-muted hover:text-ink inline-flex items-center gap-1">
          <ArrowLeft size={15} /> Finance
        </Link>
        <button onClick={() => window.print()} className="btn-primary !rounded-full">
          <Printer size={15} /> Print or save as PDF
        </button>
      </div>

      <article className="card p-6 sm:p-10 max-w-3xl mx-auto bg-white print:shadow-none print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-4 border-b border-line pb-5">
          <div>
            <Logo />
            <h1 className="font-display text-2xl mt-4">Business records statement</h1>
            <p className="text-sm text-muted">Prepared {date} from ReStocka daily logs</p>
          </div>
          <div className="text-right text-sm">
            <div className="font-medium">{data.supplier.name}</div>
            <div className="text-muted">Owner: {data.supplier.owner}</div>
            <div className="text-muted">
              {TYPE_LABEL[data.supplier.type]} · {data.supplier.zone}, Lagos
            </div>
            <div className="text-muted">
              Buyer rating ★ {data.supplier.rating}
              {data.supplier.verified ? " · ID verified" : ""}
            </div>
          </div>
        </header>

        {!data.ready || !s || !g || !sm ? (
          <p className="py-8 text-sm text-muted">This business has logged {data.daysLogged} of the last 28 days. A statement needs at least {data.daysNeeded} days of logs.</p>
        ) : (
          <>
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-5 border-b border-line">
              <Stat label="Credit readiness" value={`Band ${s.band}`} sub={`${Math.round(s.repayChance * 100)}% est. on-time repayment`} />
              <Stat label="Green rating" value={g.grade} sub={g.greenLoanEligible ? "Green-loan eligible" : "Not yet eligible"} />
              <Stat label="Average weekly sales" value={naira(sm.avgWeeklySalesNgn)} sub={`${sm.salesSteadinessPct}% steady week to week`} />
              <Stat label="Record keeping" value={`${sm.loggingPct}%`} sub={`of the last 28 days · ${sm.weeksOfRecords} weeks of records`} />
            </section>

            <section className="py-5 border-b border-line">
              <h2 className="font-display text-lg">Weekly record</h2>
              <table className="w-full text-sm mt-2">
                <thead>
                  <tr className="text-left text-xs text-muted border-b border-line">
                    <th className="py-1.5 font-medium">Week starting</th>
                    <th className="py-1.5 font-medium text-right">Sales</th>
                    <th className="py-1.5 font-medium text-right">Left over</th>
                    <th className="py-1.5 font-medium text-right">Surplus sold via ReStocka</th>
                    <th className="py-1.5 font-medium text-right">Kept from bin</th>
                  </tr>
                </thead>
                <tbody>
                  {data.weeks.map((w) => (
                    <tr key={w.from} className="border-b border-line/50 last:border-0">
                      <td className="py-1.5">{new Date(w.from + "T00:00:00").toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</td>
                      <td className="py-1.5 text-right num">{w.salesNgn ? naira(w.salesNgn) : "—"}</td>
                      <td className="py-1.5 text-right num">{w.wastePct === null ? "—" : `${w.wastePct}%`}</td>
                      <td className="py-1.5 text-right num">{w.surplusSoldNgn ? naira(w.surplusSoldNgn) : "—"}</td>
                      <td className="py-1.5 text-right num">{w.keptFromBinKg ? `${w.keptFromBinKg} kg` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="py-5 border-b border-line grid sm:grid-cols-2 gap-5 text-sm">
              <div>
                <h2 className="font-display text-lg">Resource efficiency</h2>
                <ul className="mt-2 space-y-1">
                  <li>
                    Left over at closing: <b>{g.wasteRatePct}%</b> (typical for the trade {g.typicalWastePct}%)
                  </li>
                  <li>
                    Leftovers kept out of the bin: <b>{g.divertedPct ?? "—"}%</b>
                  </li>
                  <li>
                    CO₂e avoided, last 28 days: <b>{g.co2eKg28d.toLocaleString("en-NG")} kg</b>
                  </li>
                  <li>
                    Waste trend: <b>{sm.wasteTrendPts <= 0 ? "falling" : "rising"}</b> ({Math.abs(sm.wasteTrendPts)} pts vs the month before)
                  </li>
                </ul>
              </div>
              <div>
                <h2 className="font-display text-lg">Verification</h2>
                <p className="mt-2 text-muted leading-relaxed">
                  {sm.confirmedKg28d.toLocaleString("en-NG")} kg of the {sm.keptFromBinKg28d.toLocaleString("en-NG")} kg kept from the bin in the last 28 days was confirmed by a second party (a buyer&apos;s pickup code or a farm collection). Daily sales and leftovers are reported by the seller.
                </p>
              </div>
            </section>
          </>
        )}

        <footer className="pt-5 text-[11px] text-muted leading-relaxed">
          {data.modelNote} Shared by the business owner. Statement reference {data.supplier.id}-{new Date(data.asOf).toISOString().slice(0, 10)}.
        </footer>
      </article>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <div className="text-[11px] text-muted">{label}</div>
      <div className="font-display text-xl num">{value}</div>
      <div className="text-[11px] text-muted leading-snug">{sub}</div>
    </div>
  );
}
