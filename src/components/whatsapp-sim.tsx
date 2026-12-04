"use client";

import { CheckCheck, Mic, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES } from "@/lib/catalog";
import { tier2CutoffHours } from "@/lib/pricing";
import type { ParsedListing } from "@/lib/parse-heuristic";
import { useStore } from "./store-provider";
import { clock, naira } from "./ui";

type Msg =
  | { id: number; from: "me" | "bot"; text: string; at: number }
  | { id: number; from: "draft"; parsed: ParsedListing & { source: string }; at: number; done?: boolean };

const SAMPLES = [
  "20 crate tomato, soft small, must go before 6",
  "bread remain 40, abeg make dem carry am before 8",
  "ata rodo meji basket, e don ripe",
  "15 pack jollof cooked 2pm, must go by 7",
];

export function deadlineFromHour(now: number, hour: number) {
  const d = new Date(now);
  d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
  if (d.getTime() <= now + 15 * 60_000) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export function WhatsAppSim({ supplierId, supplierName }: { supplierId: string; supplierName: string }) {
  const { snap, act, toast } = useStore();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRec | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const primed = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const idc = useRef(1);
  const now = snap?.now ?? Date.now();

  useEffect(() => {
    setMsgs([{ id: idc.current++, from: "bot", text: `Hi ${supplierName.split(" ")[0]} 👋 I'm ReStocka Bot. Tell me wetin remain — e.g. "20 crate tomato, soft, must go before 6". You fit type or send voice note.`, at: Date.now() }]);
    seen.current = new Set();
    primed.current = false;
  }, [supplierId, supplierName]);

  // Reservation alerts pushed to the seller on WhatsApp.
  useEffect(() => {
    if (!snap) return;
    if (!primed.current) {
      for (const r of snap.reservations) seen.current.add(`${r.id}:${r.status}`);
      primed.current = true;
      return;
    }
    const fresh: Msg[] = [];
    for (const r of snap.reservations) {
      if (r.batch?.supplierId !== supplierId) continue;
      const key = `${r.id}:${r.status}`;
      if (seen.current.has(key)) continue;
      seen.current.add(key);
      if (r.status === "paid")
        fresh.push({ id: idc.current++, from: "bot", text: `🔔 ${r.buyer.name} don pay ${naira(r.amount)} for ${r.qty} ${r.batch.unit} ${r.batch.item}. Ask for their 6-digit code at pickup.`, at: Date.now() });
      if (r.status === "collected") fresh.push({ id: idc.current++, from: "bot", text: `✅ Pickup confirmed: ${r.collectedQty} ${r.batch.unit}. Money go land your account tonight.`, at: Date.now() });
    }
    if (fresh.length) setMsgs((m) => [...m, ...fresh]);
  }, [snap, supplierId]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  async function send(t = text) {
    if (!t.trim()) return;
    setText("");
    setMsgs((m) => [...m, { id: idc.current++, from: "me", text: t, at: Date.now() }]);
    setBusy(true);
    const res = await fetch("/api/ai/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, nowHour: new Date(now).getHours() + new Date(now).getMinutes() / 60 }) });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) return toast(json.error, "err");
    setMsgs((m) => [...m, { id: idc.current++, from: "draft", parsed: json.parsed, at: Date.now() }]);
  }

  async function confirm(m: Extract<Msg, { from: "draft" }>) {
    const p = m.parsed;
    const deadline = deadlineFromHour(now, p.deadlineHour);
    const out = await act<{ batch: { id: string } }>("createBatch", {
      draft: {
        supplierId,
        item: p.item,
        category: p.category,
        qty: p.qty,
        unit: p.unit,
        unitKg: p.unitKg,
        originalPrice: p.originalPrice,
        deadline,
        storage: p.storage,
        condition: p.condition,
        containsMeat: p.containsMeat,
        cookedAt: p.category === "prepared_meal" ? now - 60 * 60_000 : undefined,
        source: "whatsapp",
      },
    });
    if (!out.ok) {
      setMsgs((x) => [...x, { id: idc.current++, from: "bot", text: `⚠️ I no fit list am: ${out.error}`, at: Date.now() }]);
      return;
    }
    setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, done: true } : y)).concat({ id: idc.current++, from: "bot", text: `Listed! ✅ Buyers near you go see am now. I go message you when person pay. ${CATEGORIES[p.category].tier2Hours > 0 ? `If e remain by ${clock(deadline - tier2CutoffHours({ category: p.category, deadline, listedAt: now }) * 3600_000)}, I go offer am to farms wey get standing order.` : ""}`, at: Date.now() }));
  }

  /** Voice note: speak, and the transcript is sent like a typed message. Every outcome gives feedback. */
  function voice() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const W = window as unknown as { webkitSpeechRecognition?: new () => SpeechRec; SpeechRecognition?: new () => SpeechRec };
    const SR = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!SR) return toast("This browser can't record voice notes. Try Chrome, or type the message.", "info");
    const r = new SR();
    recRef.current = r;
    let heard = false;
    r.lang = "en-NG";
    r.interimResults = false;
    r.onresult = (e) => {
      const said = e.results[0][0].transcript.trim();
      if (!said) return;
      heard = true;
      send(said);
    };
    r.onerror = (e) => {
      heard = true; // the error message replaces the "didn't catch that" note
      const msg: Record<string, string> = {
        "not-allowed": "Microphone blocked. Allow it in the address bar (🔒 → Microphone), then try again.",
        "service-not-allowed": "Microphone blocked. Allow it in the address bar (🔒 → Microphone), then try again.",
        "no-speech": "Didn't hear anything. Tap the mic and speak, or type the message.",
        "audio-capture": "No microphone found. Plug one in, or type the message.",
        network: "Voice needs an internet connection. Type the message instead.",
        aborted: "",
      };
      const text = msg[e.error] ?? "Voice note didn't work. Type the message instead.";
      if (text) toast(text, "err");
    };
    r.onend = () => {
      setListening(false);
      recRef.current = null;
      if (!heard) toast("Didn't catch that. Tap the mic and try again, or type the message.", "info");
    };
    try {
      r.start();
      setListening(true);
    } catch {
      toast("Couldn't start the microphone. Type the message instead.", "err");
    }
  }

  return (
    <div className="mx-auto w-full sm:max-w-[380px] sm:rounded-[2.2rem] sm:bg-ink sm:p-2.5 sm:shadow-2xl">
      <div className="rounded-3xl sm:rounded-[1.8rem] overflow-hidden bg-[#efe7dd] flex flex-col h-[min(560px,68vh)] sm:h-[600px] border border-line sm:border-0">
        <div className="bg-[#0b5c4b] text-white px-4 pt-3.5 pb-3 flex items-center gap-3">
          <div className="size-9 rounded-full bg-white grid place-items-center text-lg">🌿</div>
          <div className="leading-tight">
            <div className="font-semibold text-[15px]">ReStocka Bot</div>
            <div className="text-[11px] text-white/70">{listening ? "🎙 listening… tap the mic to stop" : busy ? "typing…" : "online · business account"}</div>
          </div>
        </div>
        <div ref={scroller} className="flex-1 overflow-y-auto px-3 py-3 space-y-2" style={{ backgroundImage: "radial-gradient(#e2d8cb 1px, transparent 1px)", backgroundSize: "14px 14px" }}>
          {msgs.map((m) =>
            m.from === "draft" ? (
              <DraftBubble key={m.id} m={m} now={now} onConfirm={() => confirm(m)} />
            ) : (
              <div key={m.id} className={`flex ${m.from === "me" ? "justify-end" : ""}`}>
                <div className={`pop max-w-[82%] rounded-xl px-3 py-1.5 text-[13.5px] leading-snug shadow-sm ${m.from === "me" ? "bg-[#d9fdd3] rounded-tr-sm" : "bg-white rounded-tl-sm"}`}>
                  {m.text}
                  <div className="text-[10px] text-[#667781] text-right mt-0.5 flex items-center justify-end gap-1">
                    {clock(m.at)}
                    {m.from === "me" && <CheckCheck size={12} className="text-[#53bdeb]" />}
                  </div>
                </div>
              </div>
            ),
          )}
          {busy && (
            <div className="bg-white rounded-xl px-3 py-2 w-14 shadow-sm flex gap-1">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 rounded-full bg-[#999] animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          )}
        </div>
        <div className="px-2 pt-1 pb-1 flex gap-1.5 overflow-x-auto">
          {SAMPLES.map((s) => (
            <button key={s} onClick={() => send(s)} className="shrink-0 rounded-full bg-white/90 border border-[#d7cfc3] px-2.5 py-1 text-[11px] hover:bg-white">
              {s.length > 30 ? s.slice(0, 30) + "…" : s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="p-2 flex items-center gap-2"
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? "Listening… speak now" : "Message"} className="flex-1 rounded-full bg-white px-4 py-2.5 text-sm outline-none" />
          {text ? (
            <button className="size-10 rounded-full bg-[#00a884] text-white grid place-items-center" aria-label="Send">
              <Send size={17} />
            </button>
          ) : (
            <button type="button" onClick={voice} className={`size-10 rounded-full text-white grid place-items-center ${listening ? "bg-tomato animate-pulse" : "bg-[#00a884]"}`} aria-label={listening ? "Stop recording" : "Record a voice note"} aria-pressed={listening}>
              <Mic size={18} />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

function DraftBubble({ m, now, onConfirm }: { m: Extract<Msg, { from: "draft" }>; now: number; onConfirm: () => void }) {
  const p = m.parsed;
  const r = CATEGORIES[p.category];
  const deadline = deadlineFromHour(now, p.deadlineHour);
  return (
    <div className="pop bg-white rounded-xl rounded-tl-sm shadow-sm max-w-[88%] overflow-hidden">
      <div className="px-3 pt-2 text-[13.5px]">I understand am like this 👇</div>
      <div className="m-2 rounded-lg border border-[#e6e0d6] p-2.5 text-[12.5px] space-y-1">
        <div className="flex items-center gap-2 font-semibold text-[14px]">
          <span className="text-xl">{r.emoji}</span>
          {p.qty} {p.unit} · {p.item}
        </div>
        <Row k="Category" v={r.label} />
        <Row k="Weight" v={`≈ ${Math.round(p.qty * p.unitKg)} kg`} />
        <Row k="Must go by" v={clock(deadline)} />
        <Row k="Condition" v={p.condition === "fresh" ? "Fresh" : p.condition === "soft" ? "Soft · sell today" : "Feed/compost only"} />
        <Row k="Full price" v={`${naira(p.originalPrice)}/${p.unit}`} />
        {p.containsMeat && <div className="text-[11px] text-tomato">Contains meat → never sent to pig farms</div>}
        <div className="text-[10.5px] text-[#667781] pt-1 border-t border-[#eee]">
          {p.source === "claude" ? "✨ Claude" : p.source === "gemini" ? "✨ Gemini" : "⚙️ Offline rules"} · {p.language} · {p.notes}
        </div>
      </div>
      {m.done ? (
        <div className="text-center text-[12px] py-2 text-[#00a884] font-medium border-t border-[#eee]">Listed ✓</div>
      ) : (
        <button onClick={onConfirm} className="w-full text-center text-[13px] py-2 text-[#027eb5] font-medium border-t border-[#eee] hover:bg-[#f6f6f6]">
          ✅ List am
        </button>
      )}
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3">
    <span className="text-[#667781]">{k}</span>
    <span className="text-right">{v}</span>
  </div>
);

interface SpeechRec {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}
