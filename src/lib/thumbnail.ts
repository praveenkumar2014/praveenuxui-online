/**
 * Procedural website preview renderer.
 *
 * Seed entries ship with deterministic, resolution-independent SVG "screenshots"
 * (encoded as data URIs) so the directory works fully offline — no screenshot
 * APIs, no hot-linked images, nothing to rot. Real entries can simply point
 * `imageUrl` at a hosted screenshot instead; the card handles load failures.
 */

export type Layout =
  | "product"
  | "centered"
  | "editorial"
  | "grid"
  | "commerce"
  | "bigtype"
  | "dashboard"
  | "code"
  | "search"
  | "finance"
  | "mobile"
  | "og"
  | "pricing"
  | "bento";

export type LogoShape =
  | "circle"
  | "square"
  | "triangle"
  | "diamond"
  | "ring"
  | "bars"
  | "slash"
  | "plus"
  | "half";

export type WindowUI = "list" | "board" | "palette" | "terminal" | "browser" | "wave";
type Fam = "sans" | "serif" | "mono";
type Anchor = "start" | "middle" | "end";

export interface ThumbSpec {
  layout: Layout;
  /** Brand name rendered inside the preview (defaults to the entry title). */
  brand?: string;
  bg: string;
  fg: string;
  accent: string;
  accentFg?: string;
  headline: string;
  sub?: string;
  font?: Fam;
  logo?: LogoShape;
  nav?: string[];
  cta?: string;
  badge?: string;
  deco?: "grid" | "rings" | "dots" | "none";
  ui?: WindowUI;
}

export const THUMB_WIDTH = 1600;
export const THUMB_HEIGHT = 1000;
const W = THUMB_WIDTH;
const H = THUMB_HEIGHT;

const FONT: Record<Fam, string> = {
  sans: "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  serif: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif",
  mono: "'JetBrains Mono', 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace",
};

/* ------------------------------------------------------------------ utils */

const n = (v: number) => Math.round(v * 10) / 10;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((ch) => ch + ch).join("");
  const v = parseInt(h.slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Linear blend: t=0 → a, t=1 → b. */
function mix(a: string, b: string, t: number): string {
  const A = rgb(a);
  const B = rgb(b);
  return (
    "#" +
    A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("")
  );
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const readableOn = (hex: string) => (luminance(hex) > 0.5 ? "#0a0a0a" : "#ffffff");

type Attr = Record<string, string | number | undefined>;
const attrs = (a: Attr) =>
  Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}="${typeof v === "number" ? n(v) : v}"`)
    .join(" ");

function rect(x: number, y: number, w: number, h: number, fill: string, rx = 0, extra: Attr = {}) {
  return `<rect ${attrs({ x, y, width: Math.max(0, w), height: Math.max(0, h), rx: rx || undefined, fill, ...extra })}/>`;
}

function circle(cx: number, cy: number, r: number, fill: string, extra: Attr = {}) {
  return `<circle ${attrs({ cx, cy, r, fill, ...extra })}/>`;
}

function path(d: string, fill: string, extra: Attr = {}) {
  return `<path ${attrs({ d, fill, ...extra })}/>`;
}

interface TextOpts {
  size: number;
  fill: string;
  weight?: number;
  fam?: Fam;
  anchor?: Anchor;
  ls?: number;
  opacity?: number;
}

function text(x: number, y: number, str: string, o: TextOpts) {
  return `<text ${attrs({
    x,
    y,
    "font-family": FONT[o.fam ?? "sans"],
    "font-size": o.size,
    "font-weight": o.weight ?? 400,
    fill: o.fill,
    "text-anchor": o.anchor && o.anchor !== "start" ? o.anchor : undefined,
    "letter-spacing": o.ls ? n(o.ls) : undefined,
    "fill-opacity": o.opacity,
  })}>${esc(str)}</text>`;
}

const charK = (fam: Fam, weight: number) =>
  fam === "mono" ? 0.61 : fam === "serif" ? 0.54 : weight >= 600 ? 0.58 : 0.555;

function tw(str: string, size: number, fam: Fam = "sans", weight = 400) {
  return str.length * size * charK(fam, weight);
}

function fit(lines: string[], base: number, maxW: number, fam: Fam, weight: number, lsr: number) {
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return Math.min(base, Math.floor(maxW / (longest * (charK(fam, weight) + lsr))));
}

/* ---------------------------------------------------------------- context */

interface Ctx {
  s: ThumbSpec;
  brand: string;
  slug: string;
  full: boolean;
  r: () => number;
  hf: Fam;
  dark: boolean;
  muted: string;
  faint: string;
  line: string;
  surf: string;
  surf2: string;
  accFg: string;
  /** Accent tuned for legibility as text/lines on the page background. */
  accText: string;
}

function makeCtx(brand: string, s: ThumbSpec, full: boolean, salt = ""): Ctx {
  const dark = luminance(s.bg) < 0.4;
  return {
    s,
    brand,
    slug: brand.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12) || "site",
    full,
    r: rng(hashStr(brand + s.layout + salt)),
    hf: s.font ?? "sans",
    dark,
    muted: mix(s.fg, s.bg, 0.4),
    faint: mix(s.fg, s.bg, 0.62),
    line: mix(s.fg, s.bg, dark ? 0.85 : 0.88),
    surf: mix(s.fg, s.bg, dark ? 0.955 : 0.965),
    surf2: mix(s.fg, s.bg, dark ? 0.915 : 0.93),
    accFg: s.accentFg ?? readableOn(s.accent),
    accText:
      s.accent === s.fg
        ? mix(s.fg, s.bg, 0.4)
        : Math.abs(luminance(s.accent) - luminance(s.bg)) < 0.3
          ? mix(s.accent, s.fg, 0.62)
          : s.accent,
  };
}

function shuffle<T>(c: Ctx, arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(c.r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Elements bleed off the bottom of a thumbnail but sit fully inside a full-page capture. */
const toBottom = (c: Ctx, y: number) => (c.full ? H - 56 - y : H + 80 - y);

const TASKS = [
  "Refactor onboarding flow",
  "Ship dark mode for dashboard",
  "Fix flaky checkout test",
  "Migrate auth to passkeys",
  "Update pricing page copy",
  "Improve search ranking",
  "Add keyboard shortcuts",
  "Optimize image pipeline",
  "Audit accessibility issues",
  "Draft Q3 roadmap",
];
const LABELS = ["Design", "Bug", "Feature", "Infra", "Growth"];
const PROJECTS = ["Aurora", "Field Notes", "Halo", "Northwind", "Meridian", "Atlas", "Parallel", "Solstice"];
const PRODUCTS = ["The Everyday Tote", "Daily Serum", "Merino Runner", "Ceramic Pan", "Linen Shirt", "Body Cleanser", "Travel Kit", "Wool Throw"];
const PROMPTS = ["Compare GPUs for training", "Summarize this paper", "Plan 3 days in Kyoto", "Explain transformers"];
const PHONE_TASKS = ["Morning run", "Review pull requests", "Design sync", "Book flights to Lisbon", "Water the plants", "Read 20 pages"];

/* ------------------------------------------------------------- primitives */

function glyph(shape: LogoShape, x: number, y: number, s: number, fill: string, bg: string) {
  const cx = x + s / 2;
  const cy = y + s / 2;
  switch (shape) {
    case "circle":
      return circle(cx, cy, s / 2, fill);
    case "square":
      return rect(x, y, s, s, fill, s * 0.26);
    case "triangle":
      return path(`M${n(cx)} ${n(y + s * 0.06)}L${n(x + s)} ${n(y + s * 0.92)}H${n(x)}Z`, fill);
    case "diamond":
      return path(`M${n(cx)} ${n(y)}L${n(x + s)} ${n(cy)}L${n(cx)} ${n(y + s)}L${n(x)} ${n(cy)}Z`, fill);
    case "ring":
      return circle(cx, cy, s * 0.37, "none", { stroke: fill, "stroke-width": s * 0.22 });
    case "bars":
      return [0, 1, 2]
        .map((i) => rect(x + i * s * 0.38, y + (i === 1 ? 0 : s * 0.2), s * 0.24, i === 1 ? s : s * 0.6, fill, s * 0.06))
        .join("");
    case "slash":
      return path(`M${n(x + s * 0.6)} ${n(y)}H${n(x + s)}L${n(x + s * 0.4)} ${n(y + s)}H${n(x)}Z`, fill);
    case "plus":
      return rect(x + s * 0.36, y, s * 0.28, s, fill, s * 0.06) + rect(x, y + s * 0.36, s, s * 0.28, fill, s * 0.06);
    case "half":
      return (
        circle(cx, cy, s / 2, fill) +
        path(`M${n(cx)} ${n(y + s * 0.16)}A${n(s * 0.34)} ${n(s * 0.34)} 0 0 1 ${n(cx)} ${n(y + s * 0.84)}Z`, bg)
      );
  }
}

const btnW = (label: string, size: number, h: number) => tw(label, size, "sans", 500) + h * 0.95;

function button(
  x: number,
  y: number,
  label: string,
  o: { fill: string; color: string; stroke?: string; size?: number; h?: number; anchor?: Anchor; radius?: number },
) {
  const size = o.size ?? 22;
  const h = o.h ?? 58;
  const w = btnW(label, size, h);
  const bx = o.anchor === "middle" ? x - w / 2 : o.anchor === "end" ? x - w : x;
  const svg =
    rect(bx, y, w, h, o.fill, o.radius ?? h / 2, o.stroke ? { stroke: o.stroke, "stroke-width": 1.5 } : {}) +
    text(bx + w / 2, y + h / 2 + size * 0.35, label, { size, fill: o.color, weight: 500, anchor: "middle" });
  return { svg, w, x: bx };
}

function buttonPair(c: Ctx, cx: number, y: number, primary: string, secondary: string, anchor: Anchor) {
  const w1 = btnW(primary, 22, 58);
  const w2 = btnW(secondary, 22, 58);
  const start = anchor === "middle" ? cx - (w1 + 16 + w2) / 2 : cx;
  return (
    button(start, y, primary, { fill: c.s.accent, color: c.accFg }).svg +
    button(start + w1 + 16, y, secondary, { fill: "none", color: c.s.fg, stroke: c.line }).svg
  );
}

function nav(
  c: Ctx,
  o: { center?: boolean; links?: string[]; cta?: string | null; ghost?: string | null; ctaAccent?: boolean } = {},
) {
  const { s } = c;
  const y = 40;
  const gs = 34;
  const brandFam: Fam = c.hf === "serif" ? "serif" : "sans";
  let out = glyph(s.logo ?? "circle", 80, y + 8, gs, s.fg, s.bg);
  out += text(80 + gs + 14, y + 36, c.brand, { size: 27, fill: s.fg, weight: brandFam === "serif" ? 500 : 600, fam: brandFam, ls: -0.4 });
  let right = W - 80;
  if (o.cta !== null) {
    const label = o.cta ?? "Sign up";
    const b = button(right, y, label, {
      fill: o.ctaAccent ? s.accent : s.fg,
      color: o.ctaAccent ? c.accFg : s.bg,
      size: 20,
      h: 50,
      anchor: "end",
    });
    out += b.svg;
    right = b.x - 32;
    if (o.ghost !== null) {
      const g = o.ghost ?? "Log in";
      out += text(right, y + 32, g, { size: 20, fill: s.fg, weight: 500, anchor: "end" });
    }
  }
  const links = o.links ?? s.nav ?? ["Product", "Solutions", "Pricing", "Docs"];
  const gap = 42;
  const widths = links.map((l) => tw(l, 20, "sans", 500));
  const total = widths.reduce((a, b) => a + b, 0) + gap * (links.length - 1);
  let lx = o.center ? W / 2 - total / 2 : 80 + gs + 14 + tw(c.brand, 27, brandFam, 600) + 72;
  links.forEach((l, i) => {
    out += text(lx, y + 32, l, { size: 20, fill: c.muted, weight: 500 });
    lx += widths[i] + gap;
  });
  return out;
}

function badge(c: Ctx, x: number, y: number, label: string, anchor: Anchor = "start") {
  const size = 18;
  const h = 40;
  const w = tw(label, size, "sans", 500) + 70;
  const bx = anchor === "middle" ? x - w / 2 : x;
  return (
    rect(bx, y, w, h, c.surf, h / 2, { stroke: c.line, "stroke-width": 1.5 }) +
    circle(bx + 24, y + h / 2, 5, c.s.accent) +
    text(bx + 44, y + h / 2 + 6, label, { size, fill: c.muted, weight: 500 })
  );
}

function headline(
  c: Ctx,
  x: number,
  y: number,
  o: { size: number; maxW: number; anchor?: Anchor; weight?: number; lh?: number; fill?: string; fam?: Fam; restFill?: string },
) {
  const lines = c.s.headline.split("\n");
  const fam = o.fam ?? c.hf;
  const weight = o.weight ?? (fam === "serif" ? 400 : 600);
  const lsr = fam === "serif" ? -0.015 : -0.035;
  const size = fit(lines, o.size, o.maxW, fam, weight, lsr);
  const lh = size * (o.lh ?? 1.08);
  const svg = lines
    .map((l, i) =>
      text(x, y + i * lh, l, {
        size,
        fill: i > 0 && o.restFill ? o.restFill : o.fill ?? c.s.fg,
        weight,
        fam,
        anchor: o.anchor,
        ls: size * lsr,
      }),
    )
    .join("");
  return { svg, bottom: y + (lines.length - 1) * lh, size };
}

function sub(c: Ctx, x: number, y: number, o: { size?: number; anchor?: Anchor; maxW?: number; fill?: string } = {}) {
  if (!c.s.sub) return { svg: "", bottom: y - 40 };
  const lines = c.s.sub.split("\n");
  const size = fit(lines, o.size ?? 26, o.maxW ?? 1100, "sans", 400, 0);
  const lh = size * 1.45;
  const svg = lines.map((l, i) => text(x, y + i * lh, l, { size, fill: o.fill ?? c.muted, anchor: o.anchor })).join("");
  return { svg, bottom: y + (lines.length - 1) * lh };
}

function deco(c: Ctx, kind: ThumbSpec["deco"]) {
  if (kind === "grid")
    return `<defs><pattern id="g" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="${c.line}" stroke-width="1.5"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#g)" opacity="0.55"/>`;
  if (kind === "dots")
    return `<defs><pattern id="d" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="2" fill="${c.line}"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#d)"/>`;
  if (kind === "rings")
    return Array.from({ length: 7 }, (_, i) => circle(W / 2, H + 60, 240 + i * 150, "none", { stroke: c.line, "stroke-width": 1.5 })).join("");
  return "";
}

function searchIcon(x: number, y: number, color: string) {
  return circle(x, y, 9, "none", { stroke: color, "stroke-width": 2.5 }) + path(`M${x + 7} ${y + 7}L${x + 14} ${y + 14}`, "none", { stroke: color, "stroke-width": 2.5, "stroke-linecap": "round" });
}

function seriesPath(c: Ctx, x: number, y: number, w: number, h: number, points: number, trend = 0.6) {
  const vals: number[] = [];
  let v = 0.25 + c.r() * 0.15;
  for (let i = 0; i < points; i++) {
    v += (c.r() - 0.5) * 0.18 + trend / points;
    v = Math.min(0.95, Math.max(0.05, v));
    vals.push(v);
  }
  const pts = vals.map((val, i) => [x + (i / (points - 1)) * w, y + h - val * h] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${n(px)} ${n(py)}`).join("");
  return { line, area: `${line}L${n(x + w)} ${n(y + h)}L${n(x)} ${n(y + h)}Z` };
}

function chart(c: Ctx, x: number, y: number, w: number, h: number, points = 14) {
  const { line, area } = seriesPath(c, x, y, w, h, points);
  let o = "";
  for (let k = 0; k <= 3; k++) o += rect(x, y + (k * h) / 3, w, 1.5, c.line);
  o += path(area, c.accText, { "fill-opacity": 0.12 });
  o += path(line, "none", { stroke: c.accText, "stroke-width": 4, "stroke-linejoin": "round", "stroke-linecap": "round" });
  return o;
}

function productShape(kind: number, cx: number, base: number, sc: number, color: string, cap: string) {
  switch (kind % 4) {
    case 0:
      return (
        rect(cx - 42 * sc, base - 190 * sc, 84 * sc, 190 * sc, color, 16 * sc) +
        rect(cx - 17 * sc, base - 232 * sc, 34 * sc, 46 * sc, cap, 6 * sc) +
        rect(cx - 30 * sc, base - 128 * sc, 60 * sc, 52 * sc, mix(color, "#ffffff", 0.45), 3 * sc)
      );
    case 1:
      return (
        rect(cx - 64 * sc, base - 112 * sc, 128 * sc, 112 * sc, color, 22 * sc) +
        rect(cx - 68 * sc, base - 138 * sc, 136 * sc, 36 * sc, cap, 10 * sc) +
        rect(cx - 40 * sc, base - 76 * sc, 80 * sc, 30 * sc, mix(color, "#ffffff", 0.4), 3 * sc)
      );
    case 2:
      return circle(cx, base - 88 * sc, 88 * sc, color) + circle(cx, base - 88 * sc, 52 * sc, mix(color, "#000000", 0.28));
    default:
      return (
        rect(cx - 96 * sc, base - 140 * sc, 192 * sc, 140 * sc, color, 18 * sc) +
        circle(cx - 42 * sc, base - 70 * sc, 28 * sc, cap) +
        rect(cx + 8 * sc, base - 100 * sc, 60 * sc, 11 * sc, cap, 5 * sc) +
        rect(cx + 8 * sc, base - 74 * sc, 42 * sc, 11 * sc, cap, 5 * sc)
      );
  }
}

/* ------------------------------------------------------- window contents */

function appWindow(c: Ctx, x: number, y: number, w: number, h: number, ui: WindowUI) {
  let o = rect(x, y, w, h, c.surf, 18, { stroke: c.line, "stroke-width": 1.5 });
  for (let i = 0; i < 3; i++) o += circle(x + 28 + i * 22, y + 27, 6, c.line);
  o += rect(x, y + 54, w, 1.5, c.line);
  const top = y + 54;
  const ih = h - 54;
  if (ui === "list") o += uiList(c, x, top, w, ih);
  else if (ui === "board") o += uiBoard(c, x, top, w);
  else if (ui === "palette") o += uiPalette(c, x, top, w);
  else if (ui === "terminal") o += uiTerminal(c, x, top);
  else if (ui === "browser") o += uiBrowser(c, x, top, w);
  else o += uiWave(c, x, top, w);
  return o;
}

function uiList(c: Ctx, x: number, y: number, w: number, h: number) {
  const { s } = c;
  const sw = 250;
  let o = rect(x + sw, y, 1.5, h, c.line);
  o += rect(x + 22, y + 22, 26, 26, s.accent, 7) + text(x + 60, y + 42, c.brand, { size: 18, fill: s.fg, weight: 600 });
  ["Inbox", "My issues", "Projects", "Views", "Cycles", "Roadmap", "Teams"].forEach((it, i) => {
    const iy = y + 96 + i * 44;
    if (i === 1) o += rect(x + 12, iy - 27, sw - 24, 40, c.surf2, 8);
    o += rect(x + 26, iy - 15, 16, 16, i === 1 ? s.fg : c.faint, 4);
    o += text(x + 54, iy, it, { size: 17, fill: i === 1 ? s.fg : c.muted, weight: 500 });
  });
  const mx = x + sw + 32;
  o += text(mx, y + 46, "Active issues", { size: 20, fill: s.fg, weight: 600 });
  ["All", "Backlog", "In progress"].forEach((p, i) => {
    const px = mx + 170 + i * 120;
    o += rect(px, y + 22, tw(p, 15) + 28, 34, i === 0 ? c.surf2 : "none", 17, { stroke: c.line, "stroke-width": 1.5 });
    o += text(px + 14, y + 44, p, { size: 15, fill: i === 0 ? s.fg : c.muted, weight: 500 });
  });
  const prefix = c.slug.slice(0, 3).toUpperCase();
  shuffle(c, TASKS)
    .slice(0, 9)
    .forEach((t, i) => {
      const ry = y + 76 + i * 58;
      o += rect(x + sw + 1.5, ry, w - sw - 1.5, 1.5, c.line);
      const st = i % 3;
      o += circle(mx + 8, ry + 30, 8, st === 2 ? s.accent : "none", { stroke: st === 1 ? c.faint : s.accent, "stroke-width": 2.5 });
      o += text(mx + 34, ry + 36, `${prefix}-${142 + i * 7}`, { size: 15, fill: c.faint, fam: "mono" });
      o += text(mx + 140, ry + 36, t, { size: 18, fill: s.fg, weight: 500 });
      const rx = x + w - 36;
      o += text(rx, ry + 36, `Mar ${4 + i * 3}`, { size: 15, fill: c.faint, anchor: "end" });
      o += circle(rx - 92, ry + 30, 12, mix(s.accent, c.surf, 0.25 + (i % 3) * 0.22));
      const label = LABELS[i % LABELS.length];
      const lw = tw(label, 14) + 38;
      o += rect(rx - 120 - lw, ry + 16, lw, 28, "none", 14, { stroke: c.line, "stroke-width": 1.5 });
      o += circle(rx - 120 - lw + 15, ry + 30, 4, i % 2 ? s.accent : c.faint);
      o += text(rx - 120 - lw + 26, ry + 35, label, { size: 14, fill: c.muted });
    });
  return o;
}

function uiBoard(c: Ctx, x: number, y: number, w: number) {
  const { s } = c;
  const cols = ["Backlog", "Todo", "In progress", "Done"];
  const cw = (w - 64 - 3 * 20) / 4;
  let o = "";
  const tasks = shuffle(c, TASKS);
  cols.forEach((col, ci) => {
    const cx = x + 32 + ci * (cw + 20);
    o += circle(cx + 8, y + 40, 7, ci === 2 ? s.accent : "none", { stroke: ci === 2 ? s.accent : c.faint, "stroke-width": 2.5 });
    o += text(cx + 26, y + 46, col, { size: 18, fill: s.fg, weight: 600 });
    o += text(cx + 34 + tw(col, 18, "sans", 600), y + 46, String(3 + ci), { size: 16, fill: c.faint });
    for (let k = 0; k < 4; k++) {
      const ky = y + 72 + k * 132;
      o += rect(cx, ky, cw, 116, c.surf2, 12, { stroke: c.line, "stroke-width": 1.5 });
      const t = tasks[(ci * 4 + k) % tasks.length];
      o += text(cx + 18, ky + 36, t.length > 24 ? t.slice(0, 23) + "…" : t, { size: 16, fill: s.fg, weight: 500 });
      o += rect(cx + 18, ky + 52, cw * 0.55, 9, c.line, 4.5);
      o += rect(cx + 18, ky + 78, 70, 24, mix(s.accent, c.surf2, 0.75), 12);
      o += text(cx + 53, ky + 95, LABELS[(ci + k) % LABELS.length], { size: 13, fill: s.fg, anchor: "middle", weight: 500 });
      o += circle(cx + cw - 30, ky + 90, 12, mix(s.accent, c.surf2, 0.2 + k * 0.18));
    }
  });
  return o;
}

function uiPalette(c: Ctx, x: number, y: number, w: number) {
  const { s } = c;
  let o = searchIcon(x + 40, y + 42, c.faint);
  o += text(x + 72, y + 50, "Search for apps and commands…", { size: 22, fill: c.faint });
  o += rect(x, y + 84, w, 1.5, c.line);
  o += text(x + 28, y + 124, "Suggestions", { size: 15, fill: c.faint, weight: 600 });
  ["Clipboard History", "Window Management", "Search Files", "Calendar", "Translate", "Emoji Picker"].forEach((it, i) => {
    const iy = y + 142 + i * 58;
    if (i === 0) o += rect(x + 12, iy, w - 24, 52, c.surf2, 10);
    o += rect(x + 28, iy + 12, 28, 28, i === 0 ? s.accent : mix(s.accent, c.surf, 0.35 + i * 0.1), 7);
    o += text(x + 72, iy + 33, it, { size: 19, fill: s.fg, weight: 500 });
    o += text(x + w - 32, iy + 33, i % 2 ? "Extension" : "Command", { size: 16, fill: c.faint, anchor: "end" });
  });
  return o;
}

function uiTerminal(c: Ctx, x: number, y: number) {
  const { s } = c;
  const rows: [string, string][] = [
    ["$", ` npx create-${c.slug}-app@latest my-app`],
    ["✓", " Created project in 1.2s"],
    ["✓", " Installed 212 packages"],
    ["$", ` ${c.slug} deploy --prod`],
    ["→", " Building… done in 18.4s"],
    ["✓", ` Production: https://my-app.${c.slug}.app`],
    ["$", " _"],
  ];
  return rows
    .map(([p, rest], i) => {
      const ly = y + 62 + i * 46;
      return `<text ${attrs({ x: x + 36, y: ly, "font-family": FONT.mono, "font-size": 20, "xml:space": "preserve" })}><tspan fill="${p === "$" ? c.faint : s.accent}">${esc(p)}</tspan><tspan fill="${p === "$" ? s.fg : c.muted}">${esc(rest)}</tspan></text>`;
    })
    .join("");
}

function uiBrowser(c: Ctx, x: number, y: number, w: number) {
  const { s } = c;
  let o = rect(x + w / 2 - 170, y - 42, 340, 30, c.surf2, 8);
  o += text(x + w / 2, y - 21, `${c.slug}.com`, { size: 15, fill: c.faint, anchor: "middle" });
  const px = x + 48;
  o += rect(px, y + 40, 120, 14, c.faint, 7);
  for (let i = 0; i < 4; i++) o += rect(x + w - 420 + i * 90, y + 40, 64, 12, c.line, 6);
  o += rect(px, y + 110, w * 0.42, 34, s.fg, 10) + rect(px, y + 158, w * 0.32, 34, s.fg, 10);
  o += rect(px, y + 222, w * 0.36, 12, c.faint, 6) + rect(px, y + 246, w * 0.28, 12, c.faint, 6);
  o += rect(px, y + 290, 150, 46, s.accent, 23);
  const ix = x + w * 0.56;
  o += rect(ix, y + 96, w * 0.4, 280, mix(s.accent, c.surf, 0.7), 14);
  o += circle(ix + w * 0.2, y + 236, 74, mix(s.accent, c.surf, 0.35));
  for (let i = 0; i < 3; i++) o += rect(px + i * ((w - 96) / 3), y + 420, (w - 96) / 3 - 20, 160, c.surf2, 12);
  return o;
}

function uiWave(c: Ctx, x: number, y: number, w: number) {
  const { s } = c;
  let o = circle(x + 64, y + 66, 28, s.accent) + path(`M${x + 56} ${y + 52}L${x + 78} ${y + 66}L${x + 56} ${y + 80}Z`, c.accFg);
  o += text(x + 112, y + 60, "Narration — Chapter 01", { size: 19, fill: s.fg, weight: 600 });
  o += text(x + 112, y + 86, "Voice: Aria · Stability 72%", { size: 15, fill: c.faint });
  const bars = 92;
  const bw = (w - 80) / bars;
  for (let i = 0; i < bars; i++) {
    const amp = (Math.sin(i * 0.33) * 0.4 + 0.6) * (0.35 + c.r() * 0.65);
    const bh = 18 + amp * 150;
    o += rect(x + 40 + i * bw, y + 230 - bh / 2, Math.max(2, bw - 4), bh, i < bars * 0.42 ? s.accent : c.line, 2);
  }
  o += rect(x + 40 + bars * 0.42 * bw, y + 130, 2.5, 200, s.fg);
  for (let i = 0; i < 46; i++) {
    const bh = 8 + c.r() * 46;
    o += rect(x + 40 + i * bw * 2, y + 380 - bh / 2, Math.max(2, bw * 2 - 6), bh, c.surf2, 2);
  }
  return o;
}

/* ---------------------------------------------------------------- layouts */

function lProduct(c: Ctx) {
  const { s } = c;
  let o = nav(c);
  let y = 244;
  if (s.badge) {
    o += badge(c, 80, 168, s.badge);
    y = 300;
  }
  const h = headline(c, 80, y, { size: 92, maxW: 1240 });
  const sb = sub(c, 80, h.bottom + 64, { maxW: 1000 });
  const by = sb.bottom + 42;
  o += h.svg + sb.svg + buttonPair(c, 80, by, s.cta ?? "Get started", "Learn more", "start");
  const wy = by + 112;
  return o + appWindow(c, 80, wy, 1440, toBottom(c, wy), s.ui ?? "list");
}

function lCentered(c: Ctx) {
  const { s } = c;
  let o = deco(c, s.deco ?? "grid") + nav(c, { center: true });
  let y = 300;
  if (s.badge) {
    o += badge(c, W / 2, 168, s.badge, "middle");
    y = 316;
  }
  const h = headline(c, W / 2, y, { size: 100, maxW: 1320, anchor: "middle", lh: 1.06 });
  const sb = sub(c, W / 2, h.bottom + 62, { anchor: "middle", maxW: 1000 });
  const by = sb.bottom + 42;
  o += h.svg + sb.svg + buttonPair(c, W / 2, by, s.cta ?? "Get started", "Talk to us", "middle");
  const wy = by + 110;
  return o + appWindow(c, 300, wy, 1000, toBottom(c, wy), s.ui ?? "palette");
}

function lEditorial(c: Ctx) {
  const { s } = c;
  let o = nav(c, { links: s.nav ?? ["Shop", "Stories", "About"], cta: s.cta ?? "Explore", ghost: null });
  const h = headline(c, 80, 330, { size: 108, maxW: 680, lh: 1.04 });
  const sb = sub(c, 80, h.bottom + 72, { maxW: 620, size: 24 });
  const ly = sb.bottom + 84;
  o += h.svg + sb.svg;
  o += text(80, ly, "Discover more  →", { size: 22, fill: s.fg, weight: 500 });
  o += rect(80, ly + 14, tw("Discover more", 22, "sans", 500), 2, s.fg);
  const px = 860;
  const py = 132;
  const pw = 660;
  const ph = c.full ? 808 : 810;
  o += `<defs><clipPath id="p"><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="8"/></clipPath></defs><g clip-path="url(#p)">`;
  o += rect(px, py, pw, ph, s.accent);
  o += circle(px + 400, py + 250, 128, mix(s.accent, "#ffffff", 0.3));
  o += rect(px, py + 620, pw, ph - 620, mix(s.accent, "#000000", 0.12));
  o += path(`M${px + 70} ${py + 640}V${py + 430}A125 125 0 0 1 ${px + 320} ${py + 430}V${py + 640}Z`, mix(s.accent, "#000000", 0.22));
  o += productShape(0, px + 470, py + 650, 1.25, mix(s.bg, s.accent, 0.12), mix(s.fg, s.accent, 0.3));
  o += productShape(1, px + 270, py + 650, 0.8, mix(s.bg, "#ffffff", 0.2), mix(s.fg, s.accent, 0.45));
  o += text(px + 32, py + ph - 34, "Fig. 01 — The Spring Edit", { size: 17, fill: c.accFg, opacity: 0.85 });
  return o + "</g>";
}

function lGrid(c: Ctx) {
  const { s } = c;
  let o = nav(c, { links: s.nav ?? ["Work", "Studio", "Journal", "Contact"], cta: s.cta ?? "Let's talk", ghost: null });
  const h = headline(c, 80, 252, { size: 80, maxW: 1260, weight: 500, lh: 1.1, restFill: c.muted });
  o += h.svg;
  const top = h.bottom + 92;
  const tw4 = (1440 - 60) / 4;
  const palette = shuffle(c, [s.accent, c.surf2, mix(s.accent, s.bg, 0.55), mix(s.fg, s.bg, 0.14)]);
  const names = shuffle(c, PROJECTS);
  palette.forEach((fill, i) => {
    const x = 80 + i * (tw4 + 20);
    const th = toBottom(c, top);
    const ink = readableOn(fill);
    o += rect(x, top, tw4, th, fill, 14);
    const art = (i + Math.floor(c.r() * 4)) % 4;
    if (art === 0) o += circle(x + tw4 / 2, top + 220, 92, mix(fill, ink, 0.18));
    else if (art === 1)
      o += text(x + tw4 / 2, top + 290, names[i][0], { size: 230, fill: mix(fill, ink, 0.22), weight: 600, fam: "serif", anchor: "middle" });
    else if (art === 2) for (let k = 0; k < 5; k++) o += rect(x + 32, top + 96 + k * 48, tw4 - 64, 22, mix(fill, ink, 0.14), 11);
    else {
      o += rect(x + 36, top + 90, tw4 - 72, 200, mix(fill, ink, 0.1), 10);
      o += rect(x + 60, top + 130, (tw4 - 72) * 0.5, 14, mix(fill, ink, 0.3), 7);
      o += rect(x + 60, top + 158, (tw4 - 72) * 0.35, 14, mix(fill, ink, 0.3), 7);
    }
    o += text(x + 22, top + 40, names[i], { size: 17, fill: ink, weight: 500 });
    o += text(x + tw4 - 22, top + 40, String(2025 - i), { size: 16, fill: ink, opacity: 0.6, anchor: "end" });
  });
  return o;
}

function lCommerce(c: Ctx) {
  const { s } = c;
  let o = rect(0, 0, W, 46, s.accent);
  o += text(W / 2, 29, s.badge ?? "Free shipping on orders over $75", { size: 16, fill: c.accFg, weight: 500, anchor: "middle", ls: 0.4 });
  const ny = 104;
  let lx = 80;
  (s.nav ?? ["Shop", "Collections", "Journal"]).forEach((l) => {
    o += text(lx, ny, l, { size: 19, fill: s.fg, weight: 500 });
    lx += tw(l, 19, "sans", 500) + 38;
  });
  o += text(W / 2, ny + 4, c.brand, { size: 34, fill: s.fg, weight: c.hf === "serif" ? 500 : 700, fam: c.hf, anchor: "middle", ls: c.hf === "serif" ? 0 : -1 });
  o += text(W - 80, ny, "Cart (2)", { size: 19, fill: s.fg, weight: 500, anchor: "end" });
  o += text(W - 200, ny, "Account", { size: 19, fill: s.fg, weight: 500, anchor: "end" });
  o += searchIcon(W - 340, ny - 7, s.fg);
  o += rect(0, 140, W, 1.5, c.line);
  const hy = 172;
  const hh = 440;
  o += rect(80, hy, 1440, hh, mix(s.accent, s.bg, 0.8), 14);
  const h = headline(c, 140, hy + 150, { size: 80, maxW: 640, lh: 1.04 });
  const sb = sub(c, 140, h.bottom + 56, { size: 22, maxW: 560 });
  o += h.svg + sb.svg;
  o += button(140, sb.bottom + 40, s.cta ?? "Shop now", { fill: s.fg, color: s.bg }).svg;
  o += circle(1150, hy + 230, 170, mix(s.accent, s.bg, 0.55));
  const k = Math.floor(c.r() * 4);
  o += productShape(k, 1150, hy + 370, 1.25, mix(s.fg, s.accent, 0.35), mix(s.accent, s.bg, 0.2));
  const py = hy + hh + 36;
  shuffle(c, PRODUCTS)
    .slice(0, 4)
    .forEach((name, i) => {
      const x = 80 + i * 365;
      o += rect(x, py, 345, 250, c.surf2, 12);
      o += productShape(k + i + 1, x + 172, py + 210, 0.72, mix(s.accent, s.fg, 0.15 + i * 0.12), mix(s.accent, s.bg, 0.3));
      o += text(x, py + 286, name, { size: 19, fill: s.fg, weight: 500 });
      o += text(x, py + 314, `$${28 + Math.floor(c.r() * 18) * 5}`, { size: 18, fill: c.muted });
    });
  return o;
}

function lBigtype(c: Ctx) {
  const { s } = c;
  let o = text(64, 76, c.brand, { size: 24, fill: s.fg, weight: 600, fam: c.hf });
  o += text(560, 76, s.sub ?? "Independent design studio", { size: 20, fill: c.muted });
  ["Work", "Studio", "Contact"].forEach((l, i) => (o += text(1080 + i * 120, 76, l, { size: 20, fill: s.fg, weight: 500 })));
  o += circle(W - 74, 70, 10, s.accent);
  const lines = s.headline.split("\n");
  const fam = c.hf;
  const weight = fam === "serif" ? 400 : 700;
  const lsr = fam === "serif" ? -0.03 : -0.055;
  const size = fit(lines, 280, W - 210, fam, weight, lsr);
  const lh = size * 0.94;
  const y0 = 540 - (lh * (lines.length - 1)) / 2 + size * 0.34;
  lines.forEach((l, i) => {
    const last = i === lines.length - 1 && lines.length > 1;
    o += text(64, y0 + i * lh, l, { size, fill: last ? s.accent : s.fg, weight, fam, ls: size * lsr });
  });
  const by = 930;
  o += rect(64, by - 46, W - 128, 1.5, c.line);
  ["(01) Branding", "(02) Digital", "(03) Motion"].forEach((t, i) => (o += text(64 + i * 260, by, t, { size: 19, fill: c.muted, weight: 500 })));
  o += text(W - 64, by, "Scroll to explore ↓", { size: 19, fill: c.muted, weight: 500, anchor: "end" });
  return o;
}

function lDashboard(c: Ctx) {
  const { s } = c;
  const sb = 290;
  let o = rect(0, 0, sb, H, c.surf) + rect(sb, 0, 1.5, H, c.line);
  o += glyph(s.logo ?? "square", 32, 38, 30, s.accent, c.surf) + text(76, 62, c.brand, { size: 22, fill: s.fg, weight: 600 });
  (s.nav ?? ["Overview", "Analytics", "Customers", "Reports", "Billing", "Settings"]).forEach((it, i) => {
    const iy = 150 + i * 50;
    if (i === 0) o += rect(16, iy - 31, sb - 32, 44, c.surf2, 10);
    o += rect(36, iy - 18, 18, 18, i === 0 ? s.fg : c.faint, 5);
    o += text(70, iy - 3, it, { size: 18, fill: i === 0 ? s.fg : c.muted, weight: 500 });
  });
  o += text(36, 520, "FAVORITES", { size: 13, fill: c.faint, weight: 600, ls: 1.5 });
  ["Q3 revenue", "Churn cohort", "Pipeline"].forEach((t, i) => {
    o += circle(44, 554 + i * 44, 5, [s.accent, c.faint, mix(s.accent, s.bg, 0.45)][i]);
    o += text(64, 560 + i * 44, t, { size: 17, fill: c.muted });
  });
  o += circle(48, H - 56, 16, mix(s.accent, c.surf, 0.4)) + text(76, H - 50, "Alex Morgan", { size: 17, fill: s.fg, weight: 500 });
  const mx = sb + 48;
  const right = W - 48;
  o += rect(mx, 28, 440, 50, c.surf, 12, { stroke: c.line, "stroke-width": 1.5 }) + searchIcon(mx + 26, 51, c.faint);
  o += text(mx + 52, 60, "Search…", { size: 18, fill: c.faint });
  o += rect(mx + 372, 40, 52, 26, c.surf2, 6) + text(mx + 398, 59, "⌘K", { size: 14, fill: c.muted, anchor: "middle" });
  const nb = button(right, 28, "New report", { fill: s.accent, color: c.accFg, size: 18, h: 50, anchor: "end" });
  o += nb.svg + circle(nb.x - 40, 53, 20, c.surf2);
  o += text(mx, 152, s.headline.split("\n")[0], { size: 40, fill: s.fg, weight: 600, ls: -1 });
  if (s.sub) o += text(mx, 190, s.sub.split("\n")[0], { size: 19, fill: c.muted });
  const kw = (right - mx - 60) / 4;
  [
    ["Revenue", "$84,210", "+12.4%"],
    ["Active users", "24,318", "+5.2%"],
    ["Conversion", "3.84%", "+0.6%"],
    ["Churn", "1.92%", "−0.3%"],
  ].forEach(([label, value, delta], i) => {
    const x = mx + i * (kw + 20);
    o += rect(x, 226, kw, 150, c.surf, 16, { stroke: c.line, "stroke-width": 1.5 });
    o += text(x + 24, 268, label, { size: 17, fill: c.muted });
    o += text(x + 24, 334, value, { size: 40, fill: s.fg, weight: 600, ls: -1 });
    o += text(x + kw - 24, 268, delta, { size: 16, fill: i === 3 ? c.muted : s.accent, weight: 600, anchor: "end" });
  });
  const cy = 400;
  const ch = 400;
  const cw = (right - mx) * 0.64;
  o += rect(mx, cy, cw, ch, c.surf, 16, { stroke: c.line, "stroke-width": 1.5 });
  o += text(mx + 28, cy + 50, "Revenue over time", { size: 20, fill: s.fg, weight: 600 });
  o += circle(mx + cw - 230, cy + 44, 6, s.accent) + text(mx + cw - 216, cy + 50, "This year", { size: 15, fill: c.muted });
  o += circle(mx + cw - 112, cy + 44, 6, c.faint) + text(mx + cw - 98, cy + 50, "Last year", { size: 15, fill: c.muted });
  o += chart(c, mx + 28, cy + 96, cw - 56, ch - 130, 16);
  const sx = mx + cw + 20;
  const sw = right - sx;
  o += rect(sx, cy, sw, ch, c.surf, 16, { stroke: c.line, "stroke-width": 1.5 });
  o += text(sx + 28, cy + 50, "Top channels", { size: 20, fill: s.fg, weight: 600 });
  ["Organic", "Direct", "Referral", "Social", "Email"].forEach((ch2, i) => {
    const ry = cy + 104 + i * 58;
    const pct = 0.86 - i * 0.15;
    o += text(sx + 28, ry, ch2, { size: 16, fill: c.muted });
    o += text(sx + sw - 28, ry, `${Math.round(pct * 48)}%`, { size: 16, fill: s.fg, anchor: "end", weight: 500 });
    o += rect(sx + 28, ry + 14, sw - 56, 10, c.surf2, 5) + rect(sx + 28, ry + 14, (sw - 56) * pct, 10, mix(s.accent, c.surf, i * 0.15), 5);
  });
  const ty = cy + ch + 24;
  o += rect(mx, ty, right - mx, 260, c.surf, 16, { stroke: c.line, "stroke-width": 1.5 });
  ["CUSTOMER", "PLAN", "STATUS", "MRR"].forEach((t, i) => (o += text(mx + 28 + i * 300, ty + 44, t, { size: 14, fill: c.faint, weight: 600, ls: 1 })));
  [["Northwind Labs", "Enterprise", "$4,200"], ["Globex Studio", "Pro", "$980"]].forEach(([a, b, m], i) => {
    const ry = ty + 98 + i * 54;
    o += rect(mx, ry - 34, right - mx, 1.5, c.line);
    o += text(mx + 28, ry, a, { size: 17, fill: s.fg, weight: 500 }) + text(mx + 328, ry, b, { size: 17, fill: c.muted });
    o += rect(mx + 628, ry - 22, 82, 30, mix(s.accent, c.surf, 0.78), 15) + text(mx + 669, ry - 2, "Active", { size: 14, fill: s.fg, anchor: "middle", weight: 500 });
    o += text(mx + 928, ry, m, { size: 17, fill: s.fg, weight: 500 });
  });
  return o;
}

function codeLines(c: Ctx): [number, [string, string][]][] {
  const k = c.s.accent;
  const str = mix(c.s.accent, c.s.fg, 0.5);
  const fn = c.s.fg;
  const p = c.muted;
  const cm = c.faint;
  if (c.r() < 0.5)
    return [
      [0, [[k, "import"], [p, " { "], [fn, "createClient"], [p, " } "], [k, "from"], [str, ` '@${c.slug}/sdk'`]]],
      [0, []],
      [0, [[k, "const"], [fn, " client"], [p, " = "], [fn, "createClient"], [p, "("], [str, "env.API_KEY"], [p, ")"]]],
      [0, []],
      [0, [[cm, "// Fetch the ten newest projects"]]],
      [0, [[k, "const"], [p, " { "], [fn, "data"], [p, ", "], [fn, "error"], [p, " } = "], [k, "await"], [fn, " client"]]],
      [2, [[p, "."], [fn, "from"], [p, "("], [str, "'projects'"], [p, ")"]]],
      [2, [[p, "."], [fn, "select"], [p, "("], [str, "'id, name, status'"], [p, ")"]]],
      [2, [[p, "."], [fn, "order"], [p, "("], [str, "'created_at'"], [p, ")"]]],
      [2, [[p, "."], [fn, "limit"], [p, "("], [k, "10"], [p, ")"]]],
      [0, []],
      [0, [[k, "if"], [p, " ("], [fn, "error"], [p, ") "], [k, "throw"], [fn, " error"]]],
      [0, []],
      [0, [[k, "export async function"], [fn, " GET"], [p, "() {"]]],
      [2, [[k, "return"], [fn, " Response"], [p, "."], [fn, "json"], [p, "("], [fn, "data"], [p, ")"]]],
      [0, [[p, "}"]]],
    ];
  return [
    [0, [[k, "import"], [fn, " { serve }"], [k, " from"], [str, ` '@${c.slug}/server'`]]],
    [0, [[k, "import"], [fn, " { db }"], [k, " from"], [str, " './db'"]]],
    [0, []],
    [0, [[cm, "// Runs at the edge, close to your users"]]],
    [0, [[fn, "serve"], [p, "("], [k, "async"], [p, " ("], [fn, "req"], [p, ") => {"]]],
    [2, [[k, "const"], [fn, " url"], [p, " = "], [k, "new"], [fn, " URL"], [p, "("], [fn, "req"], [p, "."], [fn, "url"], [p, ")"]]],
    [2, [[k, "const"], [fn, " id"], [p, " = "], [fn, "url"], [p, "."], [fn, "searchParams"], [p, "."], [fn, "get"], [p, "("], [str, "'id'"], [p, ")"]]],
    [0, []],
    [2, [[k, "const"], [fn, " user"], [p, " = "], [k, "await"], [fn, " db"], [p, "."], [fn, "users"], [p, "."], [fn, "find"], [p, "({ "], [fn, "id"], [p, " })"]]],
    [2, [[k, "if"], [p, " (!"], [fn, "user"], [p, ") "], [k, "return"], [fn, " notFound"], [p, "()"]]],
    [0, []],
    [2, [[k, "return"], [fn, " Response"], [p, "."], [fn, "json"], [p, "("], [fn, "user"], [p, ", {"]]],
    [4, [[fn, "headers"], [p, ": { "], [str, "'cache-control'"], [p, ": "], [str, "'s-maxage=60'"], [p, " }"]]],
    [2, [[p, "})"]]],
    [0, [[p, "})"]]],
  ];
}

function lCode(c: Ctx) {
  const { s } = c;
  let o = nav(c);
  let y = 290;
  if (s.badge) {
    o += badge(c, 80, 178, s.badge);
    y = 310;
  }
  const h = headline(c, 80, y, { size: 82, maxW: 700, lh: 1.08 });
  const sb = sub(c, 80, h.bottom + 60, { maxW: 680, size: 24 });
  const by = sb.bottom + 42;
  o += h.svg + sb.svg + buttonPair(c, 80, by, s.cta ?? "Start building", "Docs", "start");
  const iy = by + 96;
  o += rect(80, iy, 440, 56, c.surf, 12, { stroke: c.line, "stroke-width": 1.5 });
  o += text(104, iy + 35, `$ npm i @${c.slug}/sdk`, { size: 19, fill: c.muted, fam: "mono" });
  o += rect(482, iy + 18, 14, 16, "none", 3, { stroke: c.faint, "stroke-width": 2 }) + rect(488, iy + 23, 14, 16, c.surf, 3, { stroke: c.faint, "stroke-width": 2 });
  const ex = 840;
  const ey = 150;
  const ew = 680;
  const eh = c.full ? 790 : 800;
  o += rect(ex, ey, ew, eh, c.surf, 18, { stroke: c.line, "stroke-width": 1.5 });
  o += rect(ex, ey + 56, ew, 1.5, c.line);
  o += text(ex + 32, ey + 36, "index.ts", { size: 17, fill: s.fg, fam: "mono" }) + rect(ex + 20, ey + 53, 112, 3, s.accent);
  o += text(ex + 172, ey + 36, "schema.sql", { size: 17, fill: c.faint, fam: "mono" });
  codeLines(c).forEach(([indent, toks], i) => {
    const ly = ey + 110 + i * 38;
    o += text(ex + 52, ly, String(i + 1), { size: 17, fill: c.line, fam: "mono", anchor: "end" });
    if (!toks.length) return;
    const tsp = toks.map(([col, t]) => `<tspan fill="${col}">${esc(t)}</tspan>`).join("");
    o += `<text ${attrs({ x: ex + 80 + indent * 11.6, y: ly, "font-family": FONT.mono, "font-size": 19, "xml:space": "preserve" })}>${tsp}</text>`;
  });
  return o;
}

function lSearch(c: Ctx) {
  const { s } = c;
  let o = nav(c);
  const h = headline(c, W / 2, 320, { size: 84, maxW: 1200, anchor: "middle", weight: c.hf === "serif" ? 400 : 500, lh: 1.08 });
  const sb = sub(c, W / 2, h.bottom + 58, { anchor: "middle", maxW: 900, size: 24 });
  o += h.svg + sb.svg;
  const bx = 330;
  const by = sb.bottom + 60;
  const bw = 940;
  o += rect(bx, by, bw, 180, c.surf, 28, { stroke: c.line, "stroke-width": 1.5 });
  o += text(bx + 40, by + 66, s.cta ?? "Ask anything…", { size: 26, fill: c.faint });
  ["Search", "Research", "Labs"].forEach((chip, i) => {
    const cx = bx + 32 + i * 136;
    o += rect(cx, by + 112, 124, 42, i === 0 ? c.surf2 : "none", 21, { stroke: c.line, "stroke-width": 1.5 });
    if (i === 0) o += circle(cx + 22, by + 133, 5, s.accent);
    o += text(cx + (i === 0 ? 36 : 22), by + 139, chip, { size: 16, fill: i === 0 ? s.fg : c.muted, weight: 500 });
  });
  o += circle(bx + bw - 150, by + 133, 22, "none", { stroke: c.line, "stroke-width": 1.5 });
  o += circle(bx + bw - 96, by + 133, 22, "none", { stroke: c.line, "stroke-width": 1.5 });
  o += circle(bx + bw - 44, by + 133, 24, s.accent);
  o += path(`M${bx + bw - 44} ${by + 145}V${by + 121}M${bx + bw - 54} ${by + 131}L${bx + bw - 44} ${by + 121}L${bx + bw - 34} ${by + 131}`, "none", {
    stroke: c.accFg,
    "stroke-width": 3,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  const prompts = shuffle(c, PROMPTS).slice(0, 3);
  const widths = prompts.map((p) => tw(p, 17) + 48);
  let px = W / 2 - (widths.reduce((a, b) => a + b, 0) + 32) / 2;
  prompts.forEach((p, i) => {
    o += rect(px, by + 216, widths[i], 46, "none", 23, { stroke: c.line, "stroke-width": 1.5 });
    o += text(px + 24, by + 245, p, { size: 17, fill: c.muted });
    px += widths[i] + 16;
  });
  o += text(W / 2, H - 48, "Pro  ·  Enterprise  ·  API  ·  Careers  ·  Blog", { size: 16, fill: c.faint, anchor: "middle" });
  return o;
}

function lFinance(c: Ctx) {
  const { s } = c;
  let o = nav(c, { cta: "Open account", ctaAccent: true });
  let y = 300;
  if (s.badge) {
    o += badge(c, 80, 184, s.badge);
    y = 318;
  }
  const h = headline(c, 80, y, { size: 84, maxW: 700, lh: 1.06 });
  const sb = sub(c, 80, h.bottom + 60, { maxW: 640, size: 24 });
  const by = sb.bottom + 44;
  o += h.svg + sb.svg;
  o += rect(80, by, 580, 68, c.surf, 34, { stroke: c.line, "stroke-width": 1.5 });
  o += text(114, by + 42, "Enter your email", { size: 20, fill: c.faint });
  o += button(80 + 580 - 7, by + 7, s.cta ?? "Get started", { fill: s.accent, color: c.accFg, h: 54, size: 19, anchor: "end" }).svg;
  o += text(80, by + 122, "★★★★★  Trusted by 200,000+ companies", { size: 17, fill: c.faint });
  const px = 860;
  const py = 140;
  const pw = 660;
  o += rect(px, py, pw, 560, c.surf, 24, { stroke: c.line, "stroke-width": 1.5 });
  o += text(px + 40, py + 64, "Total balance", { size: 18, fill: c.muted });
  o += text(px + 40, py + 130, "$4,218,392.07", { size: 54, fill: s.fg, weight: 600, ls: -1.5 });
  o += text(px + 40, py + 172, "+$182,400.12 this month", { size: 18, fill: c.accText, weight: 500 });
  ["1W", "1M", "3M", "1Y"].forEach((r2, i) => {
    const rx = px + pw - 230 + i * 52;
    if (i === 2) o += rect(rx - 6, py + 42, 50, 32, c.surf2, 8);
    o += text(rx + 19, py + 64, r2, { size: 15, fill: i === 2 ? s.fg : c.faint, anchor: "middle", weight: 500 });
  });
  o += chart(c, px + 40, py + 220, pw - 80, 290, 22);
  const cx = 1010;
  const cy = 618;
  const fill = s.accent;
  o += rect(cx, cy, 440, 272, fill, 24, { stroke: mix(fill, "#000000", 0.15), "stroke-width": 1.5 });
  o += text(cx + 36, cy + 58, c.brand, { size: 26, fill: c.accFg, weight: 600 });
  o += rect(cx + 36, cy + 100, 62, 46, mix(fill, c.accFg, 0.35), 9);
  o += text(cx + 36, cy + 230, "••••  ••••  ••••  4021", { size: 22, fill: c.accFg, fam: "mono", opacity: 0.9 });
  o += text(cx + 404, cy + 58, "DEBIT", { size: 15, fill: c.accFg, weight: 600, anchor: "end", ls: 2, opacity: 0.75 });
  return o;
}

function phone(c: Ctx, x: number, y: number, w: number, h: number, variant: number) {
  const { s } = c;
  const screen = c.dark ? mix(s.bg, "#ffffff", 0.05) : "#ffffff";
  const ink = readableOn(screen);
  const inkMuted = mix(ink, screen, 0.45);
  const inkLine = mix(ink, screen, 0.88);
  let o = rect(x, y, w, h, c.dark ? "#2b2b2e" : "#111111", 56);
  o += rect(x + 11, y + 11, w - 22, h - 22, screen, 46);
  o += rect(x + w / 2 - 50, y + 26, 100, 30, "#000000", 15);
  o += text(x + 44, y + 50, "9:41", { size: 16, fill: ink, weight: 600 });
  const ix = x + 34;
  const iw = w - 68;
  if (variant === 0) {
    o += text(ix, y + 128, "Today", { size: 32, fill: ink, weight: 700, ls: -0.8 });
    o += text(ix, y + 160, "6 tasks · 2 done", { size: 15, fill: inkMuted });
    PHONE_TASKS.forEach((t, i) => {
      const ry = y + 214 + i * 60;
      const done = i < 2;
      o += circle(ix + 13, ry - 6, 12, done ? s.accent : "none", { stroke: done ? s.accent : inkMuted, "stroke-width": 2 });
      if (done) o += path(`M${ix + 7} ${ry - 6}L${ix + 12} ${ry - 1}L${ix + 20} ${ry - 11}`, "none", { stroke: c.accFg, "stroke-width": 2.5, "stroke-linecap": "round" });
      o += text(ix + 38, ry, t, { size: 17, fill: done ? inkMuted : ink, weight: 500 });
      o += rect(ix, ry + 22, iw, 1.5, inkLine);
    });
  } else if (variant === 1) {
    const cx = x + w / 2;
    const cy = y + 270;
    const r = 96;
    const circ = 2 * Math.PI * r;
    o += text(ix, y + 120, "Focus", { size: 30, fill: ink, weight: 700, ls: -0.8 });
    o += circle(cx, cy, r, "none", { stroke: inkLine, "stroke-width": 24 });
    o += circle(cx, cy, r, "none", {
      stroke: s.accent,
      "stroke-width": 24,
      "stroke-linecap": "round",
      "stroke-dasharray": `${n(circ * 0.72)} ${n(circ)}`,
      transform: `rotate(-90 ${cx} ${cy})`,
    });
    o += text(cx, cy + 14, "72%", { size: 42, fill: ink, weight: 700, anchor: "middle", ls: -1 });
    [["Screen time", "2h 14m"], ["Pickups", "38"], ["Focus blocks", "5"]].forEach(([a, b], i) => {
      const ry = y + 430 + i * 66;
      o += rect(ix, ry, iw, 54, mix(ink, screen, 0.95), 14);
      o += text(ix + 18, ry + 34, a, { size: 16, fill: inkMuted }) + text(ix + iw - 18, ry + 34, b, { size: 16, fill: ink, weight: 600, anchor: "end" });
    });
  } else {
    o += rect(ix, y + 92, iw, 190, s.accent, 22);
    o += text(ix + 22, y + 140, "SFO → JFK", { size: 28, fill: c.accFg, weight: 700, ls: -0.5 });
    o += text(ix + 22, y + 172, "Departs in 2h 40m", { size: 15, fill: c.accFg, opacity: 0.8 });
    o += rect(ix + 22, y + 210, iw - 44, 8, mix(s.accent, c.accFg, 0.3), 4) + rect(ix + 22, y + 210, (iw - 44) * 0.62, 8, c.accFg, 4);
    o += text(ix + 22, y + 254, "Gate B12 · Seat 14A", { size: 15, fill: c.accFg, opacity: 0.85 });
    ["Boarding  ·  10:35", "On time  ·  Terminal 2", "Baggage  ·  Belt 6"].forEach((t, i) => {
      const ry = y + 340 + i * 62;
      o += text(ix, ry, t, { size: 17, fill: ink, weight: 500 });
      o += rect(ix, ry + 22, iw, 1.5, inkLine);
    });
  }
  return o;
}

function lMobile(c: Ctx) {
  const { s } = c;
  let o = nav(c, { cta: s.cta ?? "Download", ctaAccent: true, ghost: null });
  const h = headline(c, 80, 320, { size: 88, maxW: 700, lh: 1.06 });
  const sb = sub(c, 80, h.bottom + 60, { maxW: 640, size: 24 });
  const by = sb.bottom + 46;
  o += h.svg + sb.svg;
  const badgeBg = c.dark ? "#ffffff" : "#0a0a0a";
  const badgeInk = c.dark ? "#0a0a0a" : "#ffffff";
  [["Download on the", "App Store"], ["GET IT ON", "Google Play"]].forEach(([small, big], i) => {
    const bx = 80 + i * 240;
    o += rect(bx, by, 220, 70, badgeBg, 14);
    o += circle(bx + 38, by + 35, 14, badgeInk);
    o += text(bx + 64, by + 28, small, { size: 13, fill: badgeInk, opacity: 0.8 });
    o += text(bx + 64, by + 54, big, { size: 23, fill: badgeInk, weight: 600, ls: -0.4 });
  });
  o += text(80, by + 124, "★ 4.9  ·  Editors’ Choice", { size: 18, fill: c.muted });
  const v = Math.floor(c.r() * 3);
  o += phone(c, 880, 150, 330, 690, v);
  o += phone(c, 1240, 236, 330, 690, (v + 1) % 3);
  return o;
}

function lOG(c: Ctx) {
  const { s } = c;
  let o = "";
  const gx = 1150;
  const gy = 300;
  const filled = new Set(shuffle(c, Array.from({ length: 16 }, (_, i) => i)).slice(0, 5));
  for (let i = 0; i < 16; i++) {
    const x = gx + (i % 4) * 92;
    const y = gy + Math.floor(i / 4) * 92;
    o += rect(x, y, 76, 76, filled.has(i) ? s.accent : c.surf2, 16, filled.has(i) ? {} : { stroke: c.line, "stroke-width": 1.5 });
  }
  o += rect(48, 48, W - 96, H - 96, "none", 32, { stroke: c.line, "stroke-width": 2 });
  o += glyph(s.logo ?? "circle", 112, 112, 56, s.accent, s.bg);
  o += text(190, 154, c.brand, { size: 36, fill: s.fg, weight: 600, ls: -0.6 });
  o += text(112, 336, (s.badge ?? "Blog").toUpperCase(), { size: 22, fill: c.accText, weight: 600, ls: 3 });
  const h = headline(c, 112, 440, { size: 96, maxW: 990, lh: 1.05 });
  o += h.svg + sub(c, 112, h.bottom + 72, { size: 28, maxW: 960 }).svg;
  o += text(112, 884, `${c.slug}.com`, { size: 24, fill: c.faint, fam: "mono" });
  o += text(W - 112, 884, "Read more →", { size: 24, fill: s.fg, weight: 500, anchor: "end" });
  return o;
}

function lPricing(c: Ctx) {
  const { s } = c;
  const accentText = c.accText;
  let o = text(W / 2, 118, "PRICING", { size: 17, fill: accentText, weight: 600, anchor: "middle", ls: 3 });
  const h = headline(c, W / 2, 206, { size: 70, maxW: 1200, anchor: "middle" });
  const sb = sub(c, W / 2, h.bottom + 54, { anchor: "middle", size: 22, maxW: 900 });
  o += h.svg + sb.svg;
  const ty = sb.bottom + 36;
  o += rect(W / 2 - 120, ty, 240, 52, c.surf, 26, { stroke: c.line, "stroke-width": 1.5 });
  o += rect(W / 2 - 116, ty + 4, 116, 44, s.fg, 22);
  o += text(W / 2 - 58, ty + 32, "Monthly", { size: 17, fill: s.bg, weight: 600, anchor: "middle" });
  o += text(W / 2 + 58, ty + 32, "Yearly", { size: 17, fill: c.muted, weight: 500, anchor: "middle" });
  o += text(W / 2 + 138, ty + 32, "Save 20%", { size: 16, fill: accentText, weight: 600 });
  const cy = ty + 90;
  const cw = 440;
  const x0 = (W - (cw * 3 + 48)) / 2;
  const plans: [string, string, string, string[]][] = [
    ["Starter", "$0", "For individuals getting started", ["Unlimited projects", "Basic analytics", "Community support", "1 GB storage", "Custom domain"]],
    ["Pro", "$16", "For teams that ship every week", ["Everything in Starter", "Advanced analytics", "Priority support", "100 GB storage", "Team roles"]],
    ["Enterprise", "Custom", "Security, scale and support", ["Everything in Pro", "SAML SSO & SCIM", "Audit logs", "Dedicated manager", "99.99% SLA"]],
  ];
  plans.forEach(([name, price, desc, feats], i) => {
    const x = x0 + i * (cw + 24);
    const hi = i === 1;
    o += rect(x, cy, cw, toBottom(c, cy), hi ? c.surf2 : c.surf, 22, { stroke: hi ? s.accent : c.line, "stroke-width": hi ? 2.5 : 1.5 });
    o += text(x + 36, cy + 56, name, { size: 22, fill: s.fg, weight: 600 });
    if (hi) o += rect(x + cw - 172, cy + 30, 136, 36, s.accent, 18) + text(x + cw - 104, cy + 54, "Most popular", { size: 15, fill: c.accFg, weight: 600, anchor: "middle" });
    o += text(x + 36, cy + 138, price, { size: 60, fill: s.fg, weight: 600, ls: -2 });
    if (i < 2) o += text(x + 46 + tw(price, 60, "sans", 600), cy + 138, "/month", { size: 19, fill: c.muted });
    o += text(x + 36, cy + 180, desc, { size: 18, fill: c.muted });
    o += rect(x + 36, cy + 210, cw - 72, 54, hi ? s.accent : "none", 12, hi ? {} : { stroke: c.line, "stroke-width": 1.5 });
    o += text(x + cw / 2, cy + 243, hi ? "Start free trial" : i === 0 ? "Get started" : "Contact sales", { size: 18, fill: hi ? c.accFg : s.fg, weight: 600, anchor: "middle" });
    feats.forEach((f, k) => {
      const fy = cy + 322 + k * 46;
      o += circle(x + 48, fy - 6, 11, mix(s.accent, c.surf, 0.78));
      o += path(`M${x + 43} ${fy - 6}L${x + 47} ${fy - 2}L${x + 54} ${fy - 10}`, "none", { stroke: accentText, "stroke-width": 2.5, "stroke-linecap": "round" });
      o += text(x + 72, fy, f, { size: 18, fill: s.fg });
    });
  });
  return o;
}

function lBento(c: Ctx) {
  const { s } = c;
  const accentText = c.accText;
  let o = text(80, 118, "FEATURES", { size: 17, fill: accentText, weight: 600, ls: 3 });
  const h = headline(c, 80, 198, { size: 64, maxW: 960 });
  o += h.svg;
  if (s.sub) o += text(W - 80, 198, s.sub.split("\n")[0], { size: 22, fill: c.muted, anchor: "end" });
  const top = Math.max(320, h.bottom + 70);
  const cell = (x: number, y: number, w: number, hh: number, title: string, desc: string) =>
    rect(x, y, w, hh, c.surf, 22, { stroke: c.line, "stroke-width": 1.5 }) +
    text(x + 32, y + 52, title, { size: 22, fill: s.fg, weight: 600 }) +
    text(x + 32, y + 84, desc, { size: 17, fill: c.muted });
  o += cell(80, top, 700, 320, "Realtime analytics", "Every event, streamed as it happens.");
  for (let i = 0; i < 14; i++) {
    const bh = 40 + c.r() * 130;
    o += rect(112 + i * 46, top + 290 - bh, 30, bh, i === 10 ? s.accent : mix(s.accent, c.surf, 0.62), 6);
  }
  o += cell(800, top, 340, 320, "Uptime", "Guaranteed by SLA.");
  o += text(832, top + 230, "99.99%", { size: 72, fill: s.fg, weight: 600, ls: -3 });
  o += cell(1160, top, 360, 320, "Built for teams", "Invite your whole company.");
  for (let i = 0; i < 5; i++) o += circle(1212 + i * 44, top + 210, 30, mix(s.accent, c.surf, 0.15 + i * 0.16), { stroke: c.surf, "stroke-width": 4 });
  const y2 = top + 340;
  const hh2 = toBottom(c, y2);
  o += cell(80, y2, 460, hh2, "Security", "Enterprise-grade by default.");
  ["Two-factor auth", "SAML single sign-on", "Audit logs"].forEach((t, i) => {
    const ry = y2 + 150 + i * 58;
    const on = i !== 2;
    o += text(112, ry, t, { size: 18, fill: s.fg });
    o += rect(450, ry - 22, 56, 30, on ? s.accent : c.surf2, 15) + circle(on ? 491 : 465, ry - 7, 11, on ? c.accFg : c.faint);
  });
  o += cell(560, y2, 960, hh2, "Global edge network", "35 regions · under 50ms anywhere.");
  o += `<defs><pattern id="m" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="3" fill="${c.line}"/></pattern></defs>`;
  o += rect(600, y2 + 120, 880, Math.max(0, hh2 - 150), "url(#m)", 12);
  [[760, 180], [940, 230], [1120, 170], [1300, 260], [1010, 310]].forEach(([dx, dy]) => {
    o += circle(dx, y2 + dy, 18, "none", { stroke: s.accent, "stroke-width": 2, "stroke-opacity": 0.5 }) + circle(dx, y2 + dy, 8, s.accent);
  });
  return o;
}

/* ------------------------------------------------- full-page extension */

function extension(c: Ctx, y0: number) {
  const { s } = c;
  const accentText = c.accText;
  const hw = c.hf === "serif" ? 400 : 600;
  let o = rect(80, y0, W - 160, 1.5, c.line);
  let y = y0;
  o += text(W / 2, y + 92, "Trusted by fast-growing teams", { size: 18, fill: c.faint, anchor: "middle", weight: 500 });
  ["Northwind", "Globex", "Initech", "Umbrella", "Hooli", "Stark & Co"].forEach((l, i) => {
    o += text(200 + i * 240, y + 164, l, { size: 30, fill: c.faint, weight: 600, anchor: "middle", fam: i % 3 === 1 ? "serif" : "sans", ls: -0.5 });
  });
  y += 280;
  o += text(80, y + 40, "FEATURES", { size: 16, fill: accentText, weight: 600, ls: 3 });
  o += text(80, y + 118, `Why teams choose ${c.brand}`, { size: 60, fill: s.fg, weight: hw, fam: c.hf, ls: -1.6 });
  o += text(80, y + 172, "Everything you need to move faster — without the busywork.", { size: 24, fill: c.muted });
  const fy = y + 236;
  const fw = (1440 - 40) / 3;
  ["Fast by default", "Built to scale", "Secure from day one"].forEach((t, i) => {
    const x = 80 + i * (fw + 20);
    o += rect(x, fy, fw, 360, c.surf, 22, { stroke: c.line, "stroke-width": 1.5 });
    o += rect(x + 36, fy + 40, 56, 56, mix(s.accent, c.surf, 0.75), 14) + circle(x + 64, fy + 68, 10, accentText);
    o += text(x + 36, fy + 156, t, { size: 26, fill: s.fg, weight: 600 });
    for (let k = 0; k < 3; k++) o += rect(x + 36, fy + 196 + k * 32, fw - 72 - k * 70, 12, c.line, 6);
  });
  y = fy + 360 + 150;
  o += text(W / 2, y + 70, "“", { size: 160, fill: accentText, anchor: "middle", fam: "serif" });
  ["It’s rare for a product to feel this considered.", "Our team moved faster from the very first day."].forEach((q, i) => {
    o += text(W / 2, y + 160 + i * 64, q, { size: 44, fill: s.fg, anchor: "middle", fam: "serif", ls: -0.5 });
  });
  o += circle(W / 2 - 150, y + 290, 28, mix(s.accent, c.surf, 0.4));
  o += text(W / 2 - 106, y + 284, "Maya Lindqvist", { size: 20, fill: s.fg, weight: 600 });
  o += text(W / 2 - 106, y + 312, "Head of Product, Northwind", { size: 18, fill: c.muted });
  y += 430;
  o += rect(80, y, W - 160, 380, s.accent, 28);
  o += text(W / 2, y + 160, `Get started with ${c.brand}`, { size: 62, fill: c.accFg, weight: hw, fam: c.hf, anchor: "middle", ls: -1.6 });
  o += text(W / 2, y + 214, "Free for individuals. Flexible plans for teams.", { size: 24, fill: c.accFg, anchor: "middle", opacity: 0.75 });
  o += button(W / 2, y + 258, "Start for free", { fill: c.accFg, color: s.accent, anchor: "middle" }).svg;
  y += 380 + 120;
  o += rect(80, y, W - 160, 1.5, c.line);
  o += glyph(s.logo ?? "circle", 80, y + 56, 30, s.fg, s.bg) + text(124, y + 80, c.brand, { size: 24, fill: s.fg, weight: 600, fam: c.hf });
  o += text(80, y + 134, "Designed for the way you work.", { size: 18, fill: c.muted });
  [
    ["Product", "Features", "Pricing", "Changelog", "Docs"],
    ["Company", "About", "Careers", "Blog", "Press"],
    ["Resources", "Community", "Guides", "Support", "Status"],
    ["Legal", "Privacy", "Terms", "Security", "DPA"],
  ].forEach((col, i) => {
    col.forEach((item, k) => {
      o += text(700 + i * 220, y + 80 + k * 40, item, { size: 17, fill: k === 0 ? s.fg : c.muted, weight: k === 0 ? 600 : 400 });
    });
  });
  o += text(80, y + 330, `© 2025 ${c.brand}. All rights reserved.`, { size: 16, fill: c.faint });
  return { svg: o, height: y + 400 };
}

/* -------------------------------------------------------------- public api */

const LAYOUTS: Record<Layout, (c: Ctx) => string> = {
  product: lProduct,
  centered: lCentered,
  editorial: lEditorial,
  grid: lGrid,
  commerce: lCommerce,
  bigtype: lBigtype,
  dashboard: lDashboard,
  code: lCode,
  search: lSearch,
  finance: lFinance,
  mobile: lMobile,
  og: lOG,
  pricing: lPricing,
  bento: lBento,
};

const SINGLE_FRAME: Layout[] = ["dashboard", "og", "pricing", "bento"];

export function supportsFullPage(spec: ThumbSpec): boolean {
  return !SINGLE_FRAME.includes(spec.layout);
}

/** Render raw SVG markup for a site preview. `full` appends below-the-fold sections. */
export function renderSiteSvg(brand: string, spec: ThumbSpec, full = false): string {
  const isFull = full && supportsFullPage(spec);
  const name = spec.brand ?? brand;
  const hero = LAYOUTS[spec.layout](makeCtx(name, spec, isFull));
  let body = hero;
  let height = H;
  if (isFull) {
    const ext = extension(makeCtx(name, spec, true, "ext"), H);
    body = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${hero}</svg>${ext.svg}`;
    height = ext.height;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}"><rect width="${W}" height="${height}" fill="${spec.bg}"/>${body}</svg>`;
}

export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function renderSiteImage(brand: string, spec: ThumbSpec, full = false): string {
  return svgToDataUri(renderSiteSvg(brand, spec, full));
}

