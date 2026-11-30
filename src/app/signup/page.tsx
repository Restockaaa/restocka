"use client";

import { ArrowLeft, Check, ShoppingBasket, Sprout, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard, CodeField, DemoCodeNote, PhoneField, Submit } from "@/components/auth-ui";
import { HOME_FOR, useStore } from "@/components/store-provider";
import { CATEGORIES, ZONES } from "@/lib/catalog";
import type { CategoryKey, SupplierType } from "@/lib/types";

type SignupRole = "seller" | "buyer" | "farm";
type FarmKind = "pig_farm" | "poultry_farm" | "fish_farm" | "compost";

const ROLES: { value: SignupRole; icon: typeof Store; title: string; who: string; get: string }[] = [
  { value: "seller", icon: Store, title: "I sell food", who: "Bakeries, market traders, restaurants, shops", get: "Sell what's left before it spoils, and see how to waste less next week." },
  { value: "buyer", icon: ShoppingBasket, title: "I want to buy food for less", who: "Households, students, food vendors", get: "Good food near you at 30–70% off. Reserve, pay, collect." },
  { value: "farm", icon: Sprout, title: "I collect for animals or compost", who: "Pig, poultry and fish farms, compost makers", get: "A steady supply of feed and inputs, well below market price." },
];

const BUSINESS_TYPES: { value: SupplierType; label: string }[] = [
  { value: "bakery", label: "Bakery" },
  { value: "market_trader", label: "Market trader" },
  { value: "restaurant", label: "Restaurant / food vendor" },
  { value: "supermarket", label: "Supermarket / shop" },
];

const FARM_KINDS: { value: FarmKind; label: string }[] = [
  { value: "pig_farm", label: "🐖 Pig farm" },
  { value: "poultry_farm", label: "🐔 Poultry farm" },
  { value: "fish_farm", label: "🐟 Fish farm" },
  { value: "compost", label: "🌱 Compost / black soldier fly" },
];

const FARM_CATS: CategoryKey[] = ["bread", "pastry", "tomato", "vegetables", "fruit", "prepared_meal"];
const STEPS = ["Your role", "Your details", "Verify phone"];

export default function SignupPage() {
  const router = useRouter();
  const { refreshMe, toast } = useStore();
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<SignupRole | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState<SupplierType>("bakery");
  const [farmKind, setFarmKind] = useState<FarmKind>("pig_farm");
  const [zone, setZone] = useState("");
  const [cats, setCats] = useState<CategoryKey[]>(["bread", "tomato", "vegetables"]);
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Arriving from "Sign up as a seller" etc. preselects the role.
  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get("role");
    if (r === "seller" || r === "buyer" || r === "farm") setRole(r);
  }, []);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError("Tell us your name.");
    if (role !== "buyer" && businessName.trim().length < 2) return setError(role === "farm" ? "Add your farm's name." : "Add your business name.");
    if (!zone) return setError("Choose your area.");
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email.trim())) return setError("That email doesn't look right. Check it, or leave it blank.");
    setBusy(true);
    const res = await fetch("/api/auth/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, email, mode: "signup" }) });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setError(j.error);
    setDemoCode(j.demoCode);
    setCode("");
    setStep(2);
  }

  async function verify(c = code) {
    if (c.length !== 6 || !role) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone, code: c, signup: { role, name, email, businessName, businessType, farmKind, zone, categories: cats } }),
    });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setError(j.error);
    const me = await refreshMe();
    if (me) {
      toast(`Welcome to ReStocka, ${me.name.split(" ")[0]}!`);
      router.replace(HOME_FOR[me.role] + "?welcome=1");
    }
  }

  return (
    <div className="py-4 sm:py-10">
      {/* progress */}
      <ol className="mx-auto max-w-md mb-6 flex items-center gap-2" aria-label="Sign-up steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1 flex items-center gap-2 min-w-0">
            <span className={`size-6 shrink-0 rounded-full grid place-items-center text-xs font-semibold ${i < step ? "bg-leaf text-white" : i === step ? "bg-ink text-white" : "bg-line text-muted"}`}>{i < step ? <Check size={13} /> : i + 1}</span>
            <span className={`text-xs truncate ${i === step ? "text-ink font-medium" : "text-muted"}`}>{s}</span>
            {i < STEPS.length - 1 && <span className="h-px flex-1 bg-line hidden sm:block" />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <AuthCard
          title="How will you use ReStocka?"
          sub="Pick one. You can create another account later."
          footer={
            <>
              Already have an account?{" "}
              <Link href="/login" className="text-leaf font-medium underline-offset-2 hover:underline">
                Log in
              </Link>
            </>
          }
        >
          <div className="grid gap-3" role="radiogroup">
            {ROLES.map((r) => {
              const Icon = r.icon;
              const on = role === r.value;
              return (
                <button
                  key={r.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setRole(r.value)}
                  className={`text-left rounded-2xl border-2 p-4 flex gap-3 transition ${on ? "border-leaf bg-leaf-soft/60" : "border-line hover:border-leaf/40 bg-paper"}`}
                >
                  <span className={`size-10 shrink-0 rounded-full grid place-items-center ${on ? "bg-leaf text-white" : "bg-cream text-leaf"}`}>
                    <Icon size={19} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">{r.title}</span>
                    <span className="block text-xs text-muted mt-0.5">{r.who}</span>
                    <span className="block text-sm mt-1.5 leading-snug">{r.get}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-5">
            <button className="btn-primary w-full !py-3 !rounded-full text-base" disabled={!role} onClick={() => setStep(1)}>
              Continue
            </button>
          </div>
        </AuthCard>
      )}

      {step === 1 && role && (
        <AuthCard title={role === "seller" ? "About your business" : role === "farm" ? "About your farm" : "About you"} sub="This takes under a minute.">
          <form onSubmit={sendCode} className="space-y-4">
            <label className="block">
              <span className="label">Your name</span>
              <input className="input !py-2.5 text-base" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bisi Adewale" autoFocus />
            </label>
            {role !== "buyer" && (
              <label className="block">
                <span className="label">{role === "farm" ? "Farm name" : "Business name"}</span>
                <input className="input !py-2.5 text-base" autoComplete="organization" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder={role === "farm" ? "e.g. Emeka Pig Farm" : "e.g. Mama Bisi Tomatoes"} />
              </label>
            )}
            {role === "seller" && (
              <div>
                <span className="label">What kind of business?</span>
                <div className="grid grid-cols-2 gap-2">
                  {BUSINESS_TYPES.map((t) => (
                    <button type="button" key={t.value} onClick={() => setBusinessType(t.value)} className={`rounded-xl border px-3 py-2.5 text-sm text-left ${businessType === t.value ? "border-leaf bg-leaf-soft font-medium" : "border-line bg-white"}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {role === "farm" && (
              <>
                <div>
                  <span className="label">What kind of farm?</span>
                  <div className="grid grid-cols-2 gap-2">
                    {FARM_KINDS.map((t) => (
                      <button type="button" key={t.value} onClick={() => setFarmKind(t.value)} className={`rounded-xl border px-3 py-2.5 text-sm text-left ${farmKind === t.value ? "border-leaf bg-leaf-soft font-medium" : "border-line bg-white"}`}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {farmKind === "pig_farm" && <p className="text-xs text-muted mt-1.5">Pig farms never receive food with meat or fish in it (African swine fever).</p>}
                </div>
                <div>
                  <span className="label">What will you take?</span>
                  <div className="flex flex-wrap gap-2">
                    {FARM_CATS.map((c) => {
                      const on = cats.includes(c);
                      return (
                        <button type="button" key={c} onClick={() => setCats(on ? cats.filter((x) => x !== c) : [...cats, c])} className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-leaf bg-leaf-soft font-medium" : "border-line bg-white text-muted"}`}>
                          {CATEGORIES[c].emoji} {CATEGORIES[c].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
            <label className="block">
              <span className="label">{role === "buyer" ? "Where are you?" : "Where are you based?"}</span>
              <select className="input !py-2.5 text-base" value={zone} onChange={(e) => setZone(e.target.value)}>
                <option value="">Choose your area</option>
                {Object.keys(ZONES).map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted mt-1 block">The pilot covers these Lagos areas. More are coming.</span>
            </label>
            <div>
              <PhoneField value={phone} onChange={setPhone} />
              <span className="text-xs text-muted mt-1 block">You&apos;ll log in with this number. We send a code, no password needed.</span>
            </div>
            <label className="block">
              <span className="label">
                Email <span className="font-normal text-muted">(optional)</span>
              </span>
              <input
                className="input !py-2.5 text-base"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value.slice(0, 254))}
                placeholder="you@example.com"
              />
              <span className="text-xs text-muted mt-1 block">{role === "buyer" ? "For receipts." : "For receipts and your weekly report."}</span>
            </label>
            {error && (
              <p role="alert" className="text-sm text-tomato">
                {error}{" "}
                {error.includes("Log in") && (
                  <Link href="/login" className="underline font-medium">
                    Log in
                  </Link>
                )}
              </p>
            )}
            <Submit busy={busy} disabled={phone.replace(/\D/g, "").length < 10}>
              Send my code
            </Submit>
            <button type="button" onClick={() => setStep(0)} className="w-full text-sm text-muted hover:text-ink inline-flex items-center justify-center gap-1">
              <ArrowLeft size={14} /> Back
            </button>
            <p className="text-[11px] text-muted text-center leading-relaxed">By continuing you agree to the ReStocka terms. We only use your number to sign you in and send pickup updates, and your email for receipts and reports.</p>
          </form>
        </AuthCard>
      )}

      {step === 2 && (
        <AuthCard title="Verify your phone" sub={`Enter the 6-digit code we sent to +234 ${phone.replace(/^0/, "")}.`}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              verify();
            }}
            className="space-y-4"
          >
            <DemoCodeNote
              code={demoCode}
              onUse={() => {
                setCode(demoCode!);
                verify(demoCode!);
              }}
            />
            <CodeField value={code} onChange={setCode} onComplete={verify} />
            {error && (
              <p role="alert" className="text-sm text-tomato">
                {error}
              </p>
            )}
            <Submit busy={busy} disabled={code.length !== 6}>
              Create my account
            </Submit>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted hover:text-ink" onClick={() => setStep(1)}>
                Edit details
              </button>
              <button type="button" className="text-leaf hover:underline" onClick={() => sendCode()}>
                Send a new code
              </button>
            </div>
          </form>
        </AuthCard>
      )}
    </div>
  );
}
