"use client";

import { ArrowRight, BarChart3, Loader2, MessageCircle, Search, ShoppingBasket, Sparkles, Sprout } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { HOME_FOR, useStore } from "@/components/store-provider";
import type { Kpi } from "@/lib/analytics";

const PERSONAS = [
  { user: "u-mama-bisi", role: "seller", icon: MessageCircle, who: "Mama Bisi · tomato trader, Mile 12", job: "“Sell my soft tomatoes today before they rot.”", cta: "Log in as Mama Bisi", tone: "bg-leaf text-white" },
  { user: "u-aisha", role: "buyer", icon: ShoppingBasket, who: "Aisha · student, Akoka", job: "“Good food for less, near me.”", cta: "Log in as Aisha", tone: "bg-paper" },
  { user: "u-emeka", role: "farm", icon: Sprout, who: "Emeka · pig farmer, Ikorodu", job: "“Cheap, reliable feed inputs.”", cta: "Log in as Emeka", tone: "bg-paper" },
  { user: "u-tunde", role: "seller", icon: BarChart3, who: "Tunde · bakery owner, Yaba", job: "“Stop baking too much on Mondays.”", cta: "Log in as Tunde", tone: "bg-paper" },
] as const;

const STEPS = [
  ["Log in as Mama Bisi and list by chat", "Send “20 crate tomato, soft small, must go before 6”. It becomes a priced batch.", "/login"],
  ["Photo grading", "Switch to Photo + form and tap “sample: soft”. It is graded “Soft, sell today” and priced down.", "/login"],
  ["Log in as Aisha (another browser or phone) and reserve", "Pay (simulated checkout) and get a pickup code. Mama Bisi sees the buyer coming and confirms the code.", "/login"],
  ["Log in as Emeka: the farm fallback", "Open Demo and move the clock forward. Unsold bread is offered to the pig farm; sardine rolls are blocked (swine fever).", "/login"],
  ["Log in as Tunde: insights", "₦ recovered, kg saved, and “make 8% less bread on Mondays” with the ₦ saving.", "/login"],
];

export default function Home() {
  const router = useRouter();
  const { me, demoMode, refreshMe, toast } = useStore();
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/pilot")
      .then((r) => r.json())
      .then((j) => setKpis(j.kpis ?? []));
  }, []);

  /** Demo mode: one tap logs in as the persona. Otherwise, start sign-up with that role chosen. */
  async function tryAs(userId: string, role: string) {
    if (!demoMode) return router.push(`/signup?role=${role}`);
    setBusy(userId);
    const res = await fetch("/api/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) });
    setBusy(null);
    if (!res.ok) return toast("Couldn't open the demo account.", "err");
    const who = await refreshMe();
    if (who) router.push(HOME_FOR[who.role]);
  }
  const k = (key: string) => kpis.find((x) => x.key === key);

  return (
    <div className="space-y-10 sm:space-y-14 pb-6">
      <section className="grid lg:grid-cols-2 gap-10 items-center pt-6">
        <div>
          <span className="chip bg-tomato-soft text-tomato">Pilot · Yaba & Mile 12, Lagos</span>
          <h1 className="font-display text-[clamp(2.5rem,5.5vw,4rem)] leading-[1.02] mt-4 tracking-tight">
            Sell it before it spoils.
            <br />
            <span className="text-leaf">Stock smarter next&nbsp;week.</span>
          </h1>
          <p className="text-lg text-muted mt-5 max-w-xl">ReStocka is waste-prevention software for food sellers, with a surplus marketplace built in. Every evening it tells each seller how much to make or buy tomorrow. Leftovers are listed by WhatsApp, and anything people don&apos;t buy goes to farms or compost, not the bin.</p>
          <div className="flex flex-wrap gap-3 mt-7">
            {me ? (
              <Link href={HOME_FOR[me.role]} className="btn-primary !px-5 !py-3 text-base !rounded-full">
                Continue as {me.name.split(" ")[0]} <ArrowRight size={17} />
              </Link>
            ) : (
              <>
                <Link href="/signup" className="btn-primary !px-5 !py-3 text-base !rounded-full">
                  Get started free <ArrowRight size={17} />
                </Link>
                <Link href="/market" className="btn-ghost !px-5 !py-3 text-base !rounded-full">
                  Browse deals
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="card p-6 sm:p-7 bg-[radial-gradient(circle_at_100%_100%,#e3f0e6_0,#e3f0e6_7rem,transparent_7.05rem)]">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs uppercase tracking-widest text-muted">Pilot cluster · last 28 days</div>
              <span className="chip bg-leaf-soft text-leaf-dark">
                <span className="size-1.5 rounded-full bg-leaf animate-pulse" /> Live
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-6 mt-5">
              <Big label="Food saved from the bin" value={k("kg")?.display ?? "…"} sub={k("kg")?.hint} />
              <Big label="Money recovered" value={k("ngn")?.display ?? "…"} title={k("ngn")?.exact} />
              <Big label="CO₂e avoided" value={k("co2")?.display ?? "…"} />
              <Big label="Sell-through" value={k("sell")?.display ?? "…"} sub="Target ≥ 70%" />
            </div>
            <p className="text-[11px] text-muted mt-6 pt-4 border-t border-line">Seeded demo data. Every figure is computed from the batch event ledger.</p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="font-display text-2xl">Try it as…</h2>
        <p className="text-sm text-muted mb-4">{demoMode ? "Demo accounts. One tap logs you in, no code needed." : "Pick the account type that fits you."}</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PERSONAS.map((p) => {
            const Icon = p.icon;
            const dark = p.tone.includes("leaf");
            return (
              <button key={p.user} type="button" onClick={() => tryAs(p.user, p.role)} disabled={!!busy} className={`group text-left rounded-2xl border border-line p-5 flex flex-col gap-3 hover:-translate-y-0.5 transition disabled:opacity-70 ${p.tone}`}>
                <Icon size={22} className={dark ? "text-white" : "text-leaf"} />
                <div className={`text-sm ${dark ? "text-white/75" : "text-muted"}`}>{p.who}</div>
                <div className="font-display text-lg leading-snug">{p.job}</div>
                <div className={`mt-auto text-sm font-medium inline-flex items-center gap-1 ${dark ? "text-white" : "text-leaf"}`}>
                  {busy === p.user ? <Loader2 size={15} className="animate-spin" /> : null}
                  {demoMode ? p.cta : "Sign up"} <ArrowRight size={15} className="group-hover:translate-x-0.5 transition" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="font-display text-2xl">What sellers get</h2>
        <p className="text-sm text-muted">Built on what only ReStocka sees: each seller&apos;s leftovers and what buyers nearby look for.</p>
        <div className="grid md:grid-cols-3 gap-3 mt-4">
          {[
            [Sparkles, "Tomorrow's plan, on WhatsApp", "Claude reads your leftover history and local demand and sends one short message each evening, in English or Pidgin: make 41 loaves, not 60."],
            [Search, "What buyers want", "See what people near you search for, open and buy, and what they look for but can't find. List what's missing."],
            [Sprout, "A second life for leftovers", "Choose animal feed, compost, or handle it yourself. Recovered food is tracked apart from food sold, with pickups confirmed by the farm."],
          ].map(([Icon, t, d]) => {
            const I = Icon as typeof Sparkles;
            return (
              <div key={t as string} className="card p-5">
                <span className="size-10 rounded-full bg-leaf-soft text-leaf grid place-items-center">
                  <I size={19} />
                </span>
                <h3 className="font-medium mt-3">{t as string}</h3>
                <p className="text-sm text-muted mt-1 leading-relaxed">{d as string}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid sm:grid-cols-3 gap-3">
        <Fact n="24.8 Mt" l="of household food wasted in Nigeria each year (UNEP 2024)" />
        <Fact n="~45%" l="of fresh tomatoes lost after harvest (PwC)" />
        <Fact n="10%" l="of global emissions come from food loss and waste (UN)" />
      </section>

      <details className="group card p-5">
        <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
          <span>
            <span className="font-display text-lg">Running the demo?</span>
            <span className="block text-sm text-muted">Five steps, about three minutes. Use the Demo button (top right) to move the clock.</span>
          </span>
          <span className="text-muted group-open:rotate-180 transition text-xl leading-none">⌄</span>
        </summary>
        <ol className="mt-4 grid gap-2">
          {STEPS.map(([t, d, href], i) => (
            <li key={t}>
              <Link href={href} className="flex gap-4 items-start rounded-xl p-3 hover:bg-cream">
                <span className="num font-display text-xl text-leaf w-5">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block font-medium">{t}</span>
                  <span className="block text-sm text-muted">{d}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

function Big({ label, value, sub, title }: { label: string; value: string; sub?: string; title?: string }) {
  return (
    <div className="min-w-0">
      <div title={title ?? value} className="num font-display text-[clamp(1.6rem,3.2vw,2.25rem)] leading-tight text-ink truncate">
        {value}
      </div>
      <div className="text-sm text-muted leading-snug mt-1">{label}</div>
      {sub && <div className="text-xs text-leaf mt-1 leading-snug">{sub}</div>}
    </div>
  );
}

function Fact({ n, l }: { n: string; l: string }) {
  return (
    <div className="rounded-2xl bg-paper border border-line p-4 flex items-baseline gap-3 sm:block">
      <div className="num font-display text-2xl text-tomato shrink-0">{n}</div>
      <div className="text-sm text-muted leading-snug sm:mt-1">{l}</div>
    </div>
  );
}
