"use client";

import { ArrowRight, Loader2, Sprout, Store, ShoppingBasket, BarChart3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Me } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { useStore } from "./store-provider";

export function AuthCard({ title, sub, children, footer }: { title: string; sub?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="card p-6 sm:p-8 shadow-[0_20px_60px_-30px_rgba(27,42,33,.35)]">
        <h1 className="font-display text-[1.75rem] leading-tight">{title}</h1>
        {sub && <p className="text-sm text-muted mt-1">{sub}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="text-center text-sm text-muted mt-5">{footer}</div>}
    </div>
  );
}

/** Nigerian number field with a fixed +234 prefix. */
export function PhoneField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="block">
      <span className="label">Phone number</span>
      <div className="flex items-stretch rounded-xl border border-line bg-white focus-within:border-leaf focus-within:ring-2 focus-within:ring-leaf/20">
        <span className="px-3 grid place-items-center text-sm text-muted border-r border-line select-none">🇳🇬 +234</span>
        <input
          autoFocus={autoFocus}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="803 123 4567"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d ]/g, "").slice(0, 14))}
          className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-base outline-none"
        />
      </div>
    </label>
  );
}

/** Six boxes for the one-time code. Supports paste and SMS autofill. */
export function CodeField({ value, onChange, onComplete }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = value.padEnd(6, " ").slice(0, 6).split("");
  const set = (v: string) => {
    const clean = v.replace(/\D/g, "").slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete?.(clean);
  };
  useEffect(() => refs.current[0]?.focus(), []);
  return (
    <div className="flex justify-between gap-2" onPaste={(e) => (e.preventDefault(), set(e.clipboardData.getData("text")))}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          aria-label={`Digit ${i + 1}`}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={6}
          value={d.trim()}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "");
            if (v.length > 1) return set(v); // autofill / paste into one box
            const next = (value.slice(0, i) + v + value.slice(i + 1)).slice(0, 6);
            set(next);
            if (v && i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i].trim() && i > 0) {
              refs.current[i - 1]?.focus();
              onChange(value.slice(0, i - 1));
            }
          }}
          className="num w-full aspect-square max-w-14 rounded-xl border border-line bg-white text-center text-2xl font-semibold outline-none focus:border-leaf focus:ring-2 focus:ring-leaf/20"
        />
      ))}
    </div>
  );
}

/** Demo mode only: shows the code on screen, since no SMS provider is connected. */
export function DemoCodeNote({ code, onUse }: { code?: string; onUse: () => void }) {
  if (!code) return null;
  return (
    <div className="rounded-xl bg-amber-soft border border-amber/30 p-3 text-sm flex items-center justify-between gap-3">
      <span>
        <span className="block text-xs text-[#8a5a12]">Demo: no SMS is sent. Your code is</span>
        <span className="num font-mono text-lg tracking-[.25em]">{code}</span>
      </span>
      <button type="button" onClick={onUse} className="btn-ghost !py-1.5 !px-3 text-xs">
        Fill it in
      </button>
    </div>
  );
}

export function Submit({ busy, children, disabled }: { busy?: boolean; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button className="btn-primary w-full !py-3 !rounded-full text-base" disabled={busy || disabled}>
      {busy ? <Loader2 size={17} className="animate-spin" /> : null}
      {children}
      {!busy && <ArrowRight size={17} />}
    </button>
  );
}

const ROLE_ICON: Record<Role, typeof Store> = { seller: Store, buyer: ShoppingBasket, farm: Sprout, admin: BarChart3 };
const ROLE_LABEL: Record<Role, string> = { seller: "Sellers", buyer: "Buyers", farm: "Farms & compost", admin: "ReStocka team" };

/** One-tap demo accounts for judges. Only shown in demo mode. */
export function DemoAccounts({ onDone }: { onDone: (me: Me) => void }) {
  const { demoMode, refreshMe, toast } = useStore();
  const [accounts, setAccounts] = useState<{ id: string; name: string; role: Role; business: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!demoMode) return;
    fetch("/api/auth/demo")
      .then((r) => r.json())
      .then((j) => setAccounts(j.accounts ?? []));
  }, [demoMode]);
  if (!demoMode || !accounts.length) return null;
  const featured = ["u-mama-bisi", "u-tunde", "u-aisha", "u-emeka", "u-admin"];
  const list = featured.map((id) => accounts.find((a) => a.id === id)).filter(Boolean) as typeof accounts;

  async function go(id: string) {
    setBusy(id);
    const res = await fetch("/api/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: id }) });
    const j = await res.json();
    setBusy(null);
    if (!res.ok) return toast(j.error ?? "Couldn't log in", "err");
    const me = await refreshMe();
    if (me) onDone(me);
  }

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> or try a demo account <span className="h-px flex-1 bg-line" />
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-2 min-w-0">
        {list.map((a) => {
          const Icon = ROLE_ICON[a.role];
          return (
            <li key={a.id} className="min-w-0">
              <button type="button" onClick={() => go(a.id)} disabled={!!busy} className="w-full flex items-center gap-3 rounded-2xl border border-line bg-paper px-3 py-2.5 text-left hover:bg-cream disabled:opacity-60">
                <span className="size-9 rounded-full bg-leaf-soft text-leaf grid place-items-center shrink-0">{busy === a.id ? <Loader2 size={16} className="animate-spin" /> : <Icon size={16} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{a.name}</span>
                  <span className="block text-xs text-muted leading-snug">
                    {ROLE_LABEL[a.role]} · {a.business}
                  </span>
                </span>
                <ArrowRight size={15} className="text-muted shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
