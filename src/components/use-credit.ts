"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/components/store-provider";
import type { CreditReport } from "@/lib/credit";

/** Loads the signed-in seller's credit report (the ReStocka team can pick any seller). */
export function useCredit() {
  const { me, snap } = useStore();
  const isAdmin = me?.role === "admin";
  const [supplier, setSupplier] = useState<string>("");
  const [data, setData] = useState<CreditReport | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("supplier");
    if (p) setSupplier(p);
  }, []);
  useEffect(() => {
    if (!me) return;
    let live = true;
    const q = isAdmin && supplier ? `?supplier=${supplier}` : "";
    const load = () =>
      fetch(`/api/credit${q}`)
        .then((r) => r.json())
        .then((j) => live && !j.error && setData(j));
    load();
    const id = setInterval(load, 8000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [me, isAdmin, supplier]);
  return { data, isAdmin, supplier: supplier || data?.supplier.id || "", setSupplier, suppliers: snap?.suppliers ?? [] };
}

