"use client";

import { Camera, ChevronDown, Loader2, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_LIST, ROUTE_HINT, ROUTE_LABEL, checkSafety } from "@/lib/catalog";
import { heuristicParse } from "@/lib/parse-heuristic";
import { fileToDataUrl, prepareImage, sampleTomatoPhoto } from "@/lib/photo";
import { markdown } from "@/lib/pricing";
import type { Batch, CategoryKey, Condition, RecoveryRoute, Storage, Supplier } from "@/lib/types";
import { useStore } from "./store-provider";
import { naira } from "./ui";
import { deadlineFromHour } from "./whatsapp-sim";

interface Grade {
  item: string;
  grade: Condition;
  confidence: number;
  notes: string;
  safetyFlag: boolean;
  source: string;
}

export function QuickList({ supplier }: { supplier: Supplier }) {
  const { snap, act, toast } = useStore();
  const now = snap?.now ?? Date.now();
  const [photo, setPhoto] = useState<string>();
  const [grading, setGrading] = useState(false);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [item, setItem] = useState("");
  const [qty, setQty] = useState("");
  const [time, setTime] = useState("18:00");
  const [more, setMore] = useState(false);
  const [category, setCategory] = useState<CategoryKey>("tomato");
  const [unit, setUnit] = useState("crate");
  const [unitKg, setUnitKg] = useState(25);
  const [price, setPrice] = useState(45000);
  const [storage, setStorage] = useState<Storage>("ambient");
  const [condition, setCondition] = useState<Condition>("fresh");
  const [meat, setMeat] = useState(false);
  const [cookedAt, setCookedAt] = useState("");
  const [route, setRoute] = useState<RecoveryRoute>("any");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // FR-101a: infer everything else from the item name.
  useEffect(() => {
    if (!item.trim()) return;
    const p = heuristicParse(item, 12);
    setCategory(p.category);
    setUnit(p.unit);
    setUnitKg(p.unitKg);
    setPrice(p.originalPrice);
    setStorage(CATEGORIES[p.category].requiresCold ? "chilled" : "ambient");
    setMeat(p.containsMeat);
  }, [item]);

  const deadline = useMemo(() => {
    const [h, m] = time.split(":").map(Number);
    return deadlineFromHour(now, h + (m || 0) / 60);
  }, [time, now]);

  const cookedTs = useMemo(() => {
    if (!cookedAt) return undefined;
    const [h, m] = cookedAt.split(":").map(Number);
    const d = new Date(now);
    d.setHours(h, m || 0, 0, 0);
    if (d.getTime() > now) d.setDate(d.getDate() - 1);
    return d.getTime();
  }, [cookedAt, now]);

  const canRecover = CATEGORIES[category].tier2Hours > 0;
  const routeNow: RecoveryRoute = !canRecover ? "none" : condition === "tier2_only" && route === "none" ? "any" : route;
  const safety = checkSafety({ category, storage, containsMeat: meat, cookedAt: cookedTs, deadline, hasPhoto: !!photo, now });
  const preview = markdown(
    { id: "x", supplierId: supplier.id, item, category, qty: +qty || 0, qtyRemaining: +qty || 0, unit, unitKg, originalPrice: price, listedAt: now, deadline, storage, condition, containsMeat: meat, emoji: "", terminal: null, source: "web" } as Batch,
    supplier,
    now,
  );

  async function onPhoto(src: string) {
    setGrading(true);
    setGrade(null);
    const { dataUrl, features } = await prepareImage(src);
    setPhoto(dataUrl);
    const res = await fetch("/api/ai/grade", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: dataUrl, features }) });
    const g: Grade = await res.json();
    setGrading(false);
    setGrade(g);
    setCondition(g.grade);
    if (!item && /tomato|produce/i.test(g.item + (g.source === "rules" ? " tomato" : ""))) setItem(g.source !== "rules" ? g.item : "tomato");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!item || !(+qty > 0)) return toast("Add the item and quantity.", "err");
    setBusy(true);
    const label = heuristicParse(item, 12);
    const name = item.length > 3 && !Object.keys(CATEGORIES).includes(item) ? item.charAt(0).toUpperCase() + item.slice(1) : label.item;
    const out = await act("createBatch", {
      draft: { supplierId: supplier.id, item: name, category, qty: +qty, unit, unitKg, originalPrice: price, deadline, storage, condition, containsMeat: meat, cookedAt: cookedTs, photo, recovery: canRecover ? routeNow : undefined, source: photo ? "photo" : "web" },
    });
    setBusy(false);
    if (out.ok) {
      toast(`Listed ${qty} ${unit} ${name}.`);
      setItem("");
      setQty("");
      setPhoto(undefined);
      setGrade(null);
      setCondition("fresh");
    }
  }

  const gradeStyle = { fresh: "bg-leaf-soft text-leaf-dark", soft: "bg-amber-soft text-[#8a5a12]", tier2_only: "bg-plum-soft text-plum" };
  const gradeLabel = { fresh: "Fresh", soft: "Soft — sell today", tier2_only: "Tier 2 only — feed/compost" };

  return (
    <form onSubmit={submit} className="card p-4 space-y-4">
      <div className="flex gap-3">
        <button type="button" onClick={() => fileRef.current?.click()} className="relative size-28 shrink-0 rounded-2xl border-2 border-dashed border-line bg-cream grid place-items-center overflow-hidden hover:border-leaf">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="Batch" className="absolute inset-0 size-full object-cover" />
          ) : (
            <div className="text-center text-muted text-xs">
              <Camera className="mx-auto mb-1" size={22} />
              Snap photo
            </div>
          )}
          {grading && (
            <div className="absolute inset-0 bg-ink/50 grid place-items-center text-white">
              <Loader2 className="animate-spin" />
            </div>
          )}
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={async (e) => e.target.files?.[0] && onPhoto(await fileToDataUrl(e.target.files[0]))} />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium flex items-center gap-1.5">
            <Sparkles size={14} className="text-leaf" /> Photo freshness grading
          </div>
          {grade ? (
            <div className="mt-1.5 space-y-1 pop">
              <span className={`chip ${gradeStyle[grade.grade]}`}>
                {gradeLabel[grade.grade]} · {Math.round(grade.confidence * 100)}%
              </span>
              <p className="text-xs text-muted leading-snug">{grade.notes}</p>
              {grade.safetyFlag && <p className="text-xs text-tomato">⚠ Flagged for review before it reaches buyers.</p>}
              <p className="text-[10.5px] text-muted">{grade.source === "claude" ? "Graded by Claude vision" : grade.source === "gemini" ? "Graded by Gemini vision" : "Graded by offline colour rules"}</p>
            </div>
          ) : (
            <>
              <p className="text-xs text-muted mt-1">Upload a photo and the grader labels it Fresh / Soft / Tier-2 only and adjusts the price.</p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {(["fresh", "soft", "spoiled"] as const).map((k) => (
                  <button type="button" key={k} onClick={() => onPhoto(sampleTomatoPhoto(k))} className="chip bg-cream border border-line hover:bg-amber-soft">
                    🍅 sample: {k}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-6 gap-3">
        <div className="col-span-6 sm:col-span-3">
          <label className="label">Item</label>
          <input className="input" list="items" value={item} onChange={(e) => setItem(e.target.value)} placeholder="e.g. tomatoes, bread, jollof" />
          <datalist id="items">
            {["Tomatoes", "Agege bread", "Sardine rolls", "Meat pies", "Tatashe peppers", "Rodo", "Ugwu leaves", "Bananas", "Plantain", "Jollof rice", "Yoghurt", "Chicken", "Catfish"].map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </div>
        <div className="col-span-3 sm:col-span-1">
          <label className="label">Qty ({unit})</label>
          <input className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" />
        </div>
        <div className="col-span-3 sm:col-span-2">
          <label className="label">Must go by</label>
          <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </div>

      <fieldset>
        <legend className="label">If people don&apos;t buy it in time</legend>
        {canRecover ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(["any", "feed", "compost", "none"] as const).map((k) => {
                const off = k === "none" && condition === "tier2_only";
                return (
                  <button
                    type="button"
                    key={k}
                    disabled={off}
                    onClick={() => setRoute(k)}
                    aria-pressed={routeNow === k}
                    className={`rounded-xl border px-2.5 py-2 text-xs text-left leading-snug transition disabled:opacity-40 ${routeNow === k ? "border-plum bg-plum-soft text-plum font-medium" : "border-line bg-white hover:bg-cream"}`}
                  >
                    {ROUTE_LABEL[k]}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-muted mt-1.5">{ROUTE_HINT[routeNow]}</p>
          </>
        ) : (
          <p className="text-xs text-muted rounded-xl bg-cream px-3 py-2">{CATEGORIES[category].label} can&apos;t go to animal feed or compost. It stays on sale to people until closing.</p>
        )}
      </fieldset>

      <button type="button" onClick={() => setMore((m) => !m)} className="text-xs text-muted flex items-center gap-1 hover:text-ink">
        <ChevronDown size={14} className={more ? "rotate-180" : ""} /> Inferred details ({CATEGORIES[category].label}, {unitKg} kg/{unit}, {naira(price)} full price)
      </button>
      {more && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pop">
          <div>
            <label className="label">Category</label>
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as CategoryKey)}>
              {CATEGORY_LIST.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.emoji} {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Unit</label>
            <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div>
            <label className="label">kg per unit</label>
            <input className="input" type="number" step="0.05" value={unitKg} onChange={(e) => setUnitKg(+e.target.value)} />
          </div>
          <div>
            <label className="label">Full price (₦/unit)</label>
            <input className="input" type="number" value={price} onChange={(e) => setPrice(+e.target.value)} />
          </div>
          <div>
            <label className="label">Storage</label>
            <select className="input" value={storage} onChange={(e) => setStorage(e.target.value as Storage)}>
              <option value="ambient">Ambient</option>
              <option value="chilled">Chilled</option>
              <option value="frozen">Frozen</option>
            </select>
          </div>
          <div>
            <label className="label">Condition</label>
            <select className="input" value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
              <option value="fresh">Fresh</option>
              <option value="soft">Soft</option>
              <option value="tier2_only">Tier 2 only</option>
            </select>
          </div>
          {CATEGORIES[category].requiresCookedAt && (
            <div>
              <label className="label">Cooked at</label>
              <input className="input" type="time" value={cookedAt} onChange={(e) => setCookedAt(e.target.value)} />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm mt-5">
            <input type="checkbox" checked={meat} onChange={(e) => setMeat(e.target.checked)} className="accent-leaf size-4" />
            Contains meat?
          </label>
        </div>
      )}

      {(safety.errors.length > 0 || safety.warnings.length > 0) && item && (
        <div className="space-y-1.5">
          {safety.errors.map((e) => (
            <div key={e} className="flex gap-2 text-xs text-tomato bg-tomato-soft rounded-lg px-3 py-2">
              <ShieldAlert size={14} className="shrink-0 mt-px" /> {e}
            </div>
          ))}
          {safety.warnings.map((w) => (
            <div key={w} className="flex gap-2 text-xs text-[#8a5a12] bg-amber-soft rounded-lg px-3 py-2">
              <ShieldCheck size={14} className="shrink-0 mt-px" /> {w}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl bg-cream border border-line p-3">
        <div className="min-w-0 flex-1 basis-56">
          <div className="text-xs text-muted">Smart price now</div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="num font-display text-2xl text-leaf">{naira(preview.price)}</span>
            <span className="text-xs line-through text-muted">{naira(price)}</span>
            <span className="chip bg-tomato-soft text-tomato">−{preview.discountPct}%</span>
          </div>
          <div className="text-[11px] text-muted">Drops automatically as the deadline nears ({CATEGORIES[category].label.toLowerCase()} curve, {supplier.zone} demand)</div>
        </div>
        <button className="btn-primary w-full sm:w-auto !rounded-full" disabled={busy || safety.errors.length > 0 || !item || !qty}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : null} List batch
        </button>
      </div>
    </form>
  );
}
