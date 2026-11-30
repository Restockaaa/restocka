"use client";

import { ArrowDownRight, ArrowUpRight, BadgeCheck, FileText, Landmark, Leaf, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCredit } from "@/components/use-credit";
import { PageHeader, PersonaSelect, naira, nairaCompact } from "@/components/ui";
import type { CreditReport } from "@/lib/credit";

const BAND_STYLE: Record<string, string> = {
  A: "bg-[#9fd8b4] text-ink",
  B: "bg-[#cfe9d8] text-ink",
  C: "bg-amber-soft text-[#8a5a12]",
  D: "bg-tomato-soft text-tomato",
};
const GREEN_STYLE: Record<string, string> = {
  A: "bg-leaf text-white",
  B: "bg-leaf-soft text-leaf-dark",
  C: "bg-amber-soft text-[#8a5a12]",
  D: "bg-tomato-soft text-tomato",
};

export default function FinancePage() {
  const { data, isAdmin, supplier, setSupplier, suppliers } = useCredit();
  const statementHref = `/finance/statement${isAdmin && supplier ? `?supplier=${supplier}` : ""}`;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={data?.supplier.name ?? "Finance"}
        title="Grow with your records"
        right={
          <div className="flex items-center gap-2 max-w-full">
            {isAdmin && (
              <PersonaSelect label="Showing" value={supplier} onChange={setSupplier} options={suppliers.map((s) => ({ value: s.id, label: s.name }))} />
            )}
            <Link href={statementHref} className="btn-ghost shrink-0">
              <FileText size={15} /> Lender statement
            </Link>
          </div>
        }
      />
      <p className="text-sm text-muted max-w-2xl -mt-2">
        Banks can&apos;t lend to businesses they can&apos;t see. Your daily ReStocka logs are the sales and stock records lenders ask for. Here is how ready they make you for a working-capital loan, and how green your business is.
      </p>

      {!data ? (
        <div className="card p-6 text-sm text-muted">Loading your records…</div>
      ) : !data.ready ? (
        <NotReady data={data} />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <ScoreCard data={data} statementHref={statementHref} />
            <GreenCard data={data} />
          </div>
          <Factors data={data} />
          <Records data={data} />
        </>
      )}
      <LenderNote />
    </div>
  );
}

function NotReady({ data }: { data: CreditReport }) {
  const pctDone = Math.min(100, Math.round((data.daysLogged / data.daysNeeded) * 100));
  return (
    <div className="rounded-2xl bg-ink text-white p-6 sm:p-7">
      <div className="text-xs uppercase tracking-[.14em] text-white/60">ReStocka Score</div>
      <h2 className="font-display text-2xl mt-1">Your score unlocks after {data.daysNeeded} days of logs</h2>
      <p className="text-white/75 text-sm mt-2 max-w-xl">
        You&apos;ve logged {data.daysLogged} of the last 28 days. Tell ReStocka what&apos;s left every evening (chat, photo or form) and your credit readiness and green rating appear here.
      </p>
      <div className="mt-4 h-2.5 rounded-full bg-white/15 max-w-md overflow-hidden">
        <div className="h-full rounded-full bg-[#9fd8b4]" style={{ width: `${pctDone}%` }} />
      </div>
      <div className="text-xs text-white/60 mt-1.5">
        {data.daysLogged} / {data.daysNeeded} days
      </div>
    </div>
  );
}

function ScoreCard({ data, statementHref }: { data: CreditReport; statementHref: string }) {
  const s = data.score!;
  return (
    <div className="rounded-2xl bg-ink text-white p-6 sm:p-7 relative overflow-hidden">
      <div className="absolute -right-16 -top-16 size-56 rounded-full bg-white/5" />
      <div className="flex items-center gap-2 text-xs uppercase tracking-[.14em] text-white/60">
        <Landmark size={14} /> ReStocka Score · credit readiness
      </div>
      <div className="mt-4 flex items-center gap-5">
        <div className={`size-20 shrink-0 rounded-2xl grid place-items-center font-display text-5xl ${BAND_STYLE[s.band]}`}>{s.band}</div>
        <div className="min-w-0">
          <div className="font-display text-2xl leading-tight">{s.bandLabel}</div>
          <div className="text-white/75 text-sm mt-1">
            Estimated chance of repaying a 13-week loan on time: <b className="text-white num">{Math.round(s.repayChance * 100)}%</b>
          </div>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-4 gap-1" aria-hidden>
        {(["D", "C", "B", "A"] as const).map((b) => (
          <div key={b} className={`h-2 rounded-full ${b === s.band ? BAND_STYLE[b].split(" ")[0] : "bg-white/15"}`} />
        ))}
      </div>
      <div className="mt-1 grid grid-cols-4 text-[10px] text-white/50">
        <span>D · not yet</span>
        <span>C · building</span>
        <span>B · ready</span>
        <span>A · ready</span>
      </div>
      <div className="mt-5 rounded-xl bg-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-white/60">Indicative working capital</div>
          <div className="font-display text-2xl num">{s.indicativeLimitNgn ? `up to ${nairaCompact(s.indicativeLimitNgn)}` : "Not yet"}</div>
          <div className="text-[11px] text-white/55">{s.indicativeLimitNgn ? "About 2 weeks of your average sales. The lender sets the final terms." : "Reach band B to see an indicative amount."}</div>
        </div>
        <Link href={statementHref} className="btn !rounded-full bg-[#9fd8b4] text-ink hover:bg-white">
          <FileText size={15} /> Share with a lender
        </Link>
      </div>
      <p className="text-[11px] text-white/45 mt-3 leading-relaxed">{data.modelNote}</p>
    </div>
  );
}

function GreenCard({ data }: { data: CreditReport }) {
  const g = data.green!;
  const wasteW = Math.min(100, (g.wasteRatePct / Math.max(g.typicalWastePct * 2, 1)) * 100);
  const typW = 50;
  return (
    <div className="card p-6 flex flex-col">
      <div className="flex items-center gap-2 text-xs uppercase tracking-[.14em] text-muted">
        <Leaf size={14} className="text-leaf" /> Green rating
      </div>
      <div className="mt-4 flex items-center gap-4">
        <div className={`size-16 shrink-0 rounded-2xl grid place-items-center font-display text-4xl ${GREEN_STYLE[g.grade]}`}>{g.grade}</div>
        <div>
          <div className="font-display text-xl leading-tight">{g.greenLoanEligible ? "Eligible for green-loan pricing" : "Not yet green-loan eligible"}</div>
          <div className="text-xs text-muted mt-0.5">From how much stock you waste and where your leftovers go.</div>
        </div>
      </div>
      <div className="mt-5 space-y-4 text-sm">
        <div>
          <div className="flex justify-between">
            <span>Left over at closing</span>
            <span className="num font-medium">{g.wasteRatePct}%</span>
          </div>
          <div className="relative mt-1.5 h-2 rounded-full bg-cream border border-line">
            <div className={`h-full rounded-full ${g.wasteRatePct <= g.typicalWastePct ? "bg-leaf" : "bg-tomato"}`} style={{ width: `${wasteW}%` }} />
            <div className="absolute -top-1 h-4 w-0.5 bg-ink/60" style={{ left: `${typW}%` }} title="Typical for your trade" />
          </div>
          <div className="text-[11px] text-muted mt-1">Typical for your trade: {g.typicalWastePct}%</div>
        </div>
        <div className="flex justify-between">
          <span>Leftovers kept out of the bin</span>
          <span className="num font-medium">{g.divertedPct === null ? "—" : `${g.divertedPct}%`}</span>
        </div>
        <div className="flex justify-between">
          <span>CO₂e avoided, last 28 days</span>
          <span className="num font-medium">{g.co2eKg28d.toLocaleString("en-NG")} kg</span>
        </div>
      </div>
    </div>
  );
}

function Factors({ data }: { data: CreditReport }) {
  const s = data.score!;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card p-5">
        <h2 className="font-display text-lg flex items-center gap-2">
          <ArrowUpRight size={18} className="text-leaf" /> What&apos;s helping your score
        </h2>
        <ul className="mt-3 divide-y divide-line">
          {s.helping.length === 0 && <li className="py-2 text-sm text-muted">Nothing stands out yet.</li>}
          {s.helping.map((f) => (
            <li key={f.key} className="py-2.5 flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">{f.label}</span>
              <span className="text-muted text-right">{f.value}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card p-5">
        <h2 className="font-display text-lg flex items-center gap-2">
          <ArrowDownRight size={18} className="text-tomato" /> What to improve
        </h2>
        <ul className="mt-3 divide-y divide-line">
          {s.holdingBack.length === 0 && <li className="py-2 text-sm text-muted">Nothing is pulling your score down. Keep logging every day.</li>}
          {s.holdingBack.map((f) => (
            <li key={f.key} className="py-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{f.label}</span>
                <span className="text-muted text-right">{f.value}</span>
              </div>
              <p className="text-xs text-muted mt-0.5">{f.advice}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Records({ data }: { data: CreditReport }) {
  const sm = data.summary!;
  const stats = [
    ["Average weekly sales", naira(sm.avgWeeklySalesNgn)],
    ["Sales steadiness", `${sm.salesSteadinessPct}%`],
    ["Days logged (last 28)", `${sm.loggingPct}%`],
    ["Weeks of records", String(sm.weeksOfRecords)],
  ];
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-lg">The records behind your score</h2>
          <p className="text-xs text-muted">From your daily logs and ReStocka sales. Pickups confirmed with a buyer or farm code are marked as verified.</p>
        </div>
        <span className="chip bg-leaf-soft text-leaf-dark">
          <BadgeCheck size={13} /> {sm.confirmedKg28d.toLocaleString("en-NG")} kg verified by buyers, last 28 days
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
        {stats.map(([l, v]) => (
          <div key={l} className="rounded-xl bg-cream border border-line p-3">
            <div className="text-[11px] text-muted">{l}</div>
            <div className="font-display text-xl num mt-0.5">{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm min-w-[560px]">
          <thead>
            <tr className="text-left text-xs text-muted border-b border-line">
              <th className="py-2 font-medium">Week</th>
              <th className="py-2 font-medium text-right">Sales</th>
              <th className="py-2 font-medium text-right">Left over</th>
              <th className="py-2 font-medium text-right">Surplus sold on ReStocka</th>
              <th className="py-2 font-medium text-right">Kept from the bin</th>
            </tr>
          </thead>
          <tbody>
            {data.weeks.map((w) => (
              <tr key={w.from} className="border-b border-line/60 last:border-0">
                <td className="py-2">{w.label}</td>
                <td className="py-2 text-right num">{w.salesNgn ? naira(w.salesNgn) : "—"}</td>
                <td className="py-2 text-right num">{w.wastePct === null ? "—" : `${w.wastePct}%`}</td>
                <td className="py-2 text-right num">{w.surplusSoldNgn ? naira(w.surplusSoldNgn) : "—"}</td>
                <td className="py-2 text-right num">{w.keptFromBinKg ? `${w.keptFromBinKg.toLocaleString("en-NG")} kg` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LenderNote() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card p-5 flex gap-3">
        <ShieldCheck size={20} className="text-leaf shrink-0 mt-0.5" />
        <div className="text-sm">
          <div className="font-medium">Your records stay yours</div>
          <p className="text-muted text-xs mt-1 leading-relaxed">Nothing is shared with a lender unless you download or send your statement. ReStocka handles personal data under the Nigeria Data Protection Act 2023.</p>
        </div>
      </div>
      <div className="card p-5 flex gap-3">
        <Lock size={20} className="text-plum shrink-0 mt-0.5" />
        <div className="text-sm">
          <div className="font-medium">Partner lenders: coming in the pilot</div>
          <p className="text-muted text-xs mt-1 leading-relaxed">We&apos;re inviting a microfinance bank and a fintech lender to accept ReStocka statements, with better rates for green-rated sellers. Until then, take your statement to any lender.</p>
        </div>
      </div>
    </div>
  );
}
