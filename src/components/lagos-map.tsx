"use client";

import { ZONES } from "@/lib/catalog";

/** Stylised, dependency-free map of the pilot zones. Works offline on demo day. */
const BOUNDS = { minLat: 6.47, maxLat: 6.64, minLng: 3.3, maxLng: 3.53 };
const W = 640;
const H = 400;

export const project = (lat: number, lng: number) => ({
  x: ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * W,
  y: H - ((lat - BOUNDS.minLat) / (BOUNDS.maxLat - BOUNDS.minLat)) * H,
});

export interface Pin {
  id: string;
  lat: number;
  lng: number;
  emoji: string;
  label: string;
  tone: "leaf" | "tomato" | "amber" | "plum";
  count?: number;
}

const TONE = { leaf: "#1f6b43", tomato: "#d9442a", amber: "#e3a13a", plum: "#6d4a8c" };

export function LagosMap({ pins, me, selected, onSelect, radiusKm }: { pins: Pin[]; me?: { lat: number; lng: number; label: string }; selected?: string; onSelect?: (id: string) => void; radiusKm?: number }) {
  const meP = me ? project(me.lat, me.lng) : null;
  const kmPx = W / ((BOUNDS.maxLng - BOUNDS.minLng) * 111 * Math.cos((6.55 * Math.PI) / 180));
  // Spread pins that share a location so they don't overlap.
  const seen = new Map<string, number>();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto rounded-2xl bg-[#eef3ea] border border-line" role="img" aria-label="Map of nearby surplus deals">
      <defs>
        <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0V32" fill="none" stroke="#dfe7d9" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#grid)" />
      {/* Lagos lagoon (stylised) */}
      <path d="M0 350 C 120 330, 200 390, 300 370 S 470 320, 640 350 L 640 400 L 0 400 Z" fill="#cfe3ee" />
      <path d="M380 260 C 430 290, 470 290, 520 260 S 600 240, 640 260 L 640 310 C 560 310 470 330 400 300 Z" fill="#cfe3ee" opacity=".8" />
      {/* main roads */}
      <path d="M90 60 L 170 200 L 260 330 L 300 370" stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M170 200 L 400 150 L 620 120" stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M90 60 L 170 200" stroke="#f3e3c3" strokeWidth="3" fill="none" />
      {Object.entries(ZONES).map(([name, z]) => {
        const p = project(z.lat, z.lng);
        return (
          <text key={name} x={p.x} y={p.y + 30} textAnchor="middle" className="fill-[#7c8a7f]" style={{ font: "600 11px var(--font-geist-sans)", letterSpacing: ".08em", textTransform: "uppercase" }}>
            {name}
          </text>
        );
      })}
      {meP && radiusKm && <circle cx={meP.x} cy={meP.y} r={radiusKm * kmPx} fill="#1f6b43" opacity=".06" stroke="#1f6b43" strokeOpacity=".25" strokeDasharray="4 4" />}
      {pins.map((p) => {
        const key = `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const base = project(p.lat, p.lng);
        const ang = n * 1.2;
        const x = base.x + (n ? Math.cos(ang) * 22 : 0);
        const y = base.y + (n ? Math.sin(ang) * 22 : 0);
        const on = selected === p.id;
        return (
          <g key={p.id} transform={`translate(${x},${y})`} onClick={() => onSelect?.(p.id)} className="cursor-pointer">
            <title>{p.label}</title>
            <circle r={on ? 21 : 17} fill="#fff" stroke={TONE[p.tone]} strokeWidth={on ? 4 : 2.5} />
            <text textAnchor="middle" dy="6" style={{ fontSize: on ? 19 : 16 }}>
              {p.emoji}
            </text>
            {p.count && p.count > 1 ? (
              <g transform="translate(13,-13)">
                <circle r="8" fill={TONE[p.tone]} />
                <text textAnchor="middle" dy="3.5" fill="#fff" style={{ font: "700 10px sans-serif" }}>
                  {p.count}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}
      {meP && (
        <g transform={`translate(${meP.x},${meP.y})`}>
          <circle r="16" fill="#2563eb" opacity=".18" />
          <circle r="7" fill="#2563eb" stroke="#fff" strokeWidth="3" />
          <text y="-14" textAnchor="middle" style={{ font: "600 11px var(--font-geist-sans)" }} fill="#1e3a8a">
            {me!.label}
          </text>
        </g>
      )}
    </svg>
  );
}
