"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Me } from "@/lib/auth";
import type { Snapshot } from "@/lib/store";
import type { Role } from "@/lib/types";

type Toast = { id: number; text: string; tone: "ok" | "err" | "info" };

interface Ctx {
  snap: Snapshot | null;
  me: Me | null;
  meLoaded: boolean;
  demoMode: boolean;
  act: <T = unknown>(type: string, payload?: Record<string, unknown>) => Promise<{ ok: boolean; result?: T; error?: string }>;
  refresh: () => Promise<void>;
  refreshMe: () => Promise<Me | null>;
  logout: () => Promise<void>;
  toast: (text: string, tone?: Toast["tone"]) => void;
  toasts: Toast[];
}

const StoreCtx = createContext<Ctx | null>(null);

/** Where each role lands after logging in. */
export const HOME_FOR: Record<Role, string> = { seller: "/sell", buyer: "/market", farm: "/farm", admin: "/insights" };

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setSnap(await res.json());
  }, []);

  const refreshMe = useCallback(async () => {
    const res = await fetch("/api/me", { cache: "no-store" }).catch(() => null);
    const j = res?.ok ? await res.json() : { me: null, demoMode: false };
    setMe(j.me);
    setDemoMode(!!j.demoMode);
    setMeLoaded(true);
    return j.me as Me | null;
  }, []);

  // Poll for near-realtime updates across tabs and phones (Supabase Realtime in production).
  useEffect(() => {
    refreshMe();
    refresh();
    const id = setInterval(refresh, 1500);
    return () => clearInterval(id);
  }, [refresh, refreshMe]);

  const toast = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const act: Ctx["act"] = useCallback(
    async (type, payload = {}) => {
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, ...payload }),
      });
      const json = await res.json().catch(() => ({ error: "Server error" }));
      if (!res.ok) toast(json.error ?? "Something went wrong", "err");
      if (res.status === 401) refreshMe();
      await refresh();
      return res.ok ? { ok: true, result: json.result } : { ok: false, error: json.error };
    },
    [refresh, refreshMe, toast],
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setMe(null);
    await refresh();
  }, [refresh]);

  return <StoreCtx.Provider value={{ snap, me, meLoaded, demoMode, act, refresh, refreshMe, logout, toast, toasts }}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside provider");
  return c;
}
