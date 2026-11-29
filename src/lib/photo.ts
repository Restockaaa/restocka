"use client";

export interface PhotoFeatures {
  brownRatio: number;
  darkRatio: number;
  saturation: number;
  brightness: number;
}

/** Downscale an image to ≤ max px and compute simple colour features for the offline grader. */
export async function prepareImage(src: string, max = 512): Promise<{ dataUrl: string; features: PhotoFeatures }> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let brown = 0, dark = 0, sat = 0, bri = 0, n = 0;
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    if (l > 0.93) continue; // ignore background / highlights
    const s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
    sat += s;
    bri += l;
    if (l < 0.22) dark++;
    if (r > g && g > b && l < 0.5 && s < 0.6 && r - b > 0.12) brown++;
    n++;
  }
  n = Math.max(1, n);
  return {
    dataUrl: c.toDataURL("image/jpeg", 0.82),
    features: { brownRatio: brown / n, darkRatio: dark / n, saturation: sat / n, brightness: bri / n },
  };
}

export function fileToDataUrl(f: File) {
  return new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(f);
  });
}

/** Draws a sample crate of tomatoes for the demo when no real photo is at hand. */
export function sampleTomatoPhoto(kind: "fresh" | "soft" | "spoiled"): string {
  const c = document.createElement("canvas");
  c.width = c.height = 480;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#8a6a3e"; // wooden crate
  ctx.fillRect(0, 0, 480, 480);
  for (let y = 0; y < 480; y += 60) {
    ctx.fillStyle = y % 120 ? "#7a5c33" : "#94744a";
    ctx.fillRect(0, y, 480, 56);
  }
  let seed = kind === "fresh" ? 3 : kind === "soft" ? 7 : 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const palette = {
    fresh: ["#e2231a", "#d61f16", "#ee3524", "#c81d12"],
    soft: ["#c24a2c", "#b4442a", "#a9502f", "#cf5a33"],
    spoiled: ["#6e3b22", "#5a3420", "#7d4a2a", "#4a2c1a"],
  }[kind];
  for (let i = 0; i < 34; i++) {
    const x = 30 + rnd() * 420, y = 30 + rnd() * 420, r = 38 + rnd() * 18;
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, kind === "fresh" ? "#ff8a70" : "#d98a6a");
    g.addColorStop(0.35, palette[i % 4]);
    g.addColorStop(1, kind === "spoiled" ? "#2a1a10" : "#7a1209");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (kind !== "fresh" && rnd() > 0.35) {
      ctx.fillStyle = kind === "soft" ? "rgba(110,70,30,.55)" : "rgba(40,30,20,.75)";
      ctx.beginPath();
      ctx.ellipse(x + r * 0.2, y + r * 0.1, r * 0.35, r * 0.25, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (kind === "spoiled" && rnd() > 0.5) {
      ctx.fillStyle = "rgba(220,225,200,.7)"; // mould
      ctx.beginPath();
      ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#2f6b2a";
    ctx.beginPath();
    ctx.arc(x, y - r * 0.8, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  return c.toDataURL("image/jpeg", 0.85);
}
