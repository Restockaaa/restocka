"use client";

import { BarChart3, CircleUser, FastForward, FlaskConical, HeartHandshake, Landmark, RotateCcw, ShoppingBasket, Sprout, Store } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Role } from "@/lib/types";
import { HOME_FOR, StoreProvider, useStore } from "./store-provider";
import { Sheet, clock } from "./ui";

type NavItem = { href: string; label: string; icon: typeof Store };

/** Each role sees only its own screens. */
const NAV: Record<Role, NavItem[]> = {
  seller: [
    { href: "/sell", label: "Today", icon: Store },
    { href: "/insights", label: "Insights", icon: BarChart3 },
    { href: "/finance", label: "Finance", icon: Landmark },
    { href: "/account", label: "Account", icon: CircleUser },
  ],
  buyer: [
    { href: "/market", label: "Deals", icon: ShoppingBasket },
    { href: "/impact", label: "My impact", icon: HeartHandshake },
    { href: "/account", label: "Account", icon: CircleUser },
  ],
  farm: [
    { href: "/farm", label: "Offers", icon: Sprout },
    { href: "/impact", label: "My savings", icon: HeartHandshake },
    { href: "/account", label: "Account", icon: CircleUser },
  ],
  admin: [
    { href: "/insights", label: "Pilot", icon: BarChart3 },
    { href: "/market", label: "Deals", icon: ShoppingBasket },
    { href: "/account", label: "Account", icon: CircleUser },
  ],
};

/** Which roles may open each protected page. Anything not listed is public. */
const GUARDS: { prefix: string; roles: Role[] }[] = [
  { prefix: "/sell", roles: ["seller"] },
  { prefix: "/insights", roles: ["seller", "admin"] },
  { prefix: "/finance", roles: ["seller", "admin"] },
  { prefix: "/farm", roles: ["farm"] },
  { prefix: "/impact", roles: ["buyer", "farm"] },
  { prefix: "/account", roles: ["seller", "buyer", "farm", "admin"] },
];
const AUTH_PAGES = ["/login", "/signup"];

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="15" fill="#1f6b43" />
        <path d="M9 18c0-5 4-9 10-9 1 0 2 .1 3 .4-.6 6.6-4.4 10.6-10.4 10.6H9z" fill="#faf6ee" />
        <circle cx="21.5" cy="21.5" r="3.5" fill="#d9442a" />
      </svg>
      <span className="font-display text-xl tracking-tight">
        Re<span className="text-leaf">S</span>tocka
      </span>
    </span>
  );
}

/** Judges-only controls live behind one button so they never compete with the product. */
function DemoPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { snap, act, toast } = useStore();
  const dot = { info: "bg-muted", tier2: "bg-plum", payment: "bg-amber", ai: "bg-leaf", alert: "bg-tomato" };
  const ff = async (h: number) => {
    await act("advance", { hours: h });
    toast(`Moved forward ${h}h. Scheduled jobs ran.`, "info");
  };
  return (
    <Sheet open={open} onClose={onClose} title="Demo controls">
      <div className="rounded-2xl bg-cream border border-line p-4 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs text-muted">{snap?.offsetMs ? "Demo time" : "Time now"}</div>
          <div className="num font-display text-3xl leading-tight">{snap ? clock(snap.now) : "··"}</div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => ff(1)} className="btn-ghost">
            <FastForward size={15} /> 1h
          </button>
          <button onClick={() => ff(3)} className="btn-ghost">
            3h
          </button>
        </div>
      </div>
      <p className="text-xs text-muted mt-2 leading-relaxed">Moving the clock runs the scheduled jobs: unpaid holds are released, prices drop, unsold stock moves to farms and expired batches close.</p>
      <button
        onClick={async () => {
          await act("reset");
          toast("Demo data reset. Accounts you created are kept.", "info");
        }}
        className="mt-3 w-full btn border border-line text-tomato hover:bg-tomato-soft"
      >
        <RotateCcw size={15} /> Reset demo data
      </button>
      <div className="mt-5 mb-1 text-xs font-medium text-muted uppercase tracking-wider">Live activity</div>
      <ol className="space-y-3 text-sm pb-2">
        {snap?.log.map((l, i) => (
          <li key={i} className="flex gap-2.5">
            <span className={`mt-1.5 size-2 rounded-full shrink-0 ${dot[l.kind]}`} />
            <div className="min-w-0">
              <div className="leading-snug">{l.text}</div>
              <div className="text-[11px] text-muted num">{clock(l.at)}</div>
            </div>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="fixed bottom-24 md:bottom-6 inset-x-0 z-[70] flex flex-col gap-2 items-center px-4 pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={`pop rounded-2xl px-4 py-3 text-sm shadow-lg max-w-md ${t.tone === "err" ? "bg-tomato text-white" : t.tone === "info" ? "bg-ink text-white" : "bg-leaf text-white"}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** Sends people to the right place: log in for protected pages, their own home for the wrong role. */
function useGuard() {
  const path = usePathname();
  const router = useRouter();
  const { me, meLoaded } = useStore();
  const guard = GUARDS.find((g) => path === g.prefix || path.startsWith(g.prefix + "/"));
  const onAuthPage = AUTH_PAGES.includes(path);
  const blocked = !!guard && (!me || !guard.roles.includes(me.role));

  useEffect(() => {
    if (!meLoaded) return;
    if (guard && !me) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (guard && me && !guard.roles.includes(me.role)) router.replace(HOME_FOR[me.role]);
    else if (onAuthPage && me) router.replace(HOME_FOR[me.role]);
  }, [meLoaded, me, guard, onAuthPage, path, router]);

  return { waiting: !!guard && (!meLoaded || blocked) };
}

function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { snap, me, meLoaded, demoMode } = useStore();
  const [demo, setDemo] = useState(false);
  const { waiting } = useGuard();
  const nav = me ? NAV[me.role] : [];
  const isActive = (href: string) => path === href || path.startsWith(href + "/");
  const showTabs = !!me && !AUTH_PAGES.includes(path) && path !== "/";

  return (
    <>
      <header className="print:hidden sticky top-0 z-40 bg-cream/90 backdrop-blur-md border-b border-line/70">
        <div className="mx-auto max-w-6xl px-4 h-14 flex items-center gap-6">
          <Link href={me ? HOME_FOR[me.role] : "/"} className="shrink-0" aria-label="ReStocka home">
            <Logo />
          </Link>
          {me && (
            <nav className="hidden md:flex items-center gap-1" aria-label="Main">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} aria-current={isActive(n.href) ? "page" : undefined} className={`rounded-full px-4 py-1.5 text-sm transition ${isActive(n.href) ? "bg-ink text-white" : "text-ink/75 hover:text-ink hover:bg-paper"}`}>
                  {n.label}
                </Link>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-2">
            {demoMode && (
              <button onClick={() => setDemo(true)} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1.5 text-xs hover:bg-cream" title="Demo controls (for judges)">
                <FlaskConical size={14} className="text-leaf" />
                <span className="font-medium hidden sm:inline">Demo</span>
                {snap?.offsetMs ? <span className="num text-muted">{clock(snap.now)}</span> : null}
              </button>
            )}
            {meLoaded && !me && !AUTH_PAGES.includes(path) && (
              <>
                <Link href={`/login${path !== "/" ? `?next=${encodeURIComponent(path)}` : ""}`} className="rounded-full px-3.5 py-1.5 text-sm font-medium hover:bg-paper">
                  Log in
                </Link>
                <Link href="/signup" className="rounded-full bg-leaf text-white px-3.5 py-1.5 text-sm font-medium hover:bg-leaf-dark">
                  Sign up
                </Link>
              </>
            )}
            {me && (
              <Link href="/account" className="hidden md:inline-flex items-center gap-2 rounded-full border border-line bg-paper pl-1 pr-3 py-1 text-sm hover:bg-cream" aria-label="Your account">
                <span className="size-6 rounded-full bg-leaf text-white grid place-items-center text-xs font-semibold">{me.name.charAt(0).toUpperCase()}</span>
                <span className="max-w-28 truncate">{me.name}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className={`mx-auto max-w-6xl px-4 pt-5 md:pt-8 ${showTabs ? "pb-28 md:pb-16" : "pb-16"}`}>
        {/* The page always renders (so Next.js can prefetch it for instant navigation); it stays
            hidden until the login check passes. Data is protected on the server either way. */}
        {waiting && (
          <div className="py-24 text-center text-muted text-sm" aria-live="polite">
            Loading…
          </div>
        )}
        <div hidden={waiting}>{children}</div>
      </main>

      {/* Phone tab bar, per role */}
      {showTabs && (
        <nav aria-label="Main" className="print:hidden md:hidden fixed bottom-0 inset-x-0 z-40 bg-paper/95 backdrop-blur-md border-t border-line pb-[env(safe-area-inset-bottom)]">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
            {nav.map((n) => {
              const on = isActive(n.href);
              const Icon = n.icon;
              return (
                <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] ${on ? "text-leaf font-semibold" : "text-muted"}`}>
                  <span className={`grid place-items-center h-7 w-12 rounded-full transition ${on ? "bg-leaf-soft" : ""}`}>
                    <Icon size={19} strokeWidth={on ? 2.3 : 1.8} />
                  </span>
                  {n.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      {demoMode && <DemoPanel open={demo} onClose={() => setDemo(false)} />}
      <Toasts />
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <Shell>{children}</Shell>
    </StoreProvider>
  );
}
