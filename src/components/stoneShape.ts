/**
 * Derives stable visual attributes for a tombstone from its URL.
 * Pure function — no React imports — so it can be tested independently.
 *
 * Stone text is rendered as SVG <text> elements on the stone face.
 * The viewBox is wide and tall enough for all inscription lines.
 *
 * SVG coordinate system: viewBox "0 0 110 280" (arched/shouldered) or
 * "0 0 110 300" (obelisk). The stone cap occupies the top ~40% of the
 * viewBox height; text fills the remaining ~60%.
 *
 * At a 220px DOM width the scale factor is 220/110 = 2.0, so an SVG
 * font-size of 9 renders at ~18px — legible and within the stone face.
 */

/** djb2 hash → stable integer from a URL string */
export function urlHash(url: string): number {
  let h = 5381;
  for (let i = 0; i < url.length; i++) {
    h = ((h << 5) + h) ^ url.charCodeAt(i);
    h = h >>> 0; // keep unsigned 32-bit
  }
  return h;
}

export type StoneShape = 'arched' | 'shouldered' | 'obelisk';

/** A line of inscription text to be rendered on the stone face. */
export interface InscriptionLine {
  text: string;
  /** SVG fill colour */
  fill: string;
  /** Additional SVG attributes as key-value pairs */
  attrs?: Record<string, string>;
}

/** A lichen patch: an ellipse near the stone base. */
export interface LichenPatch {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Rotation angle in degrees */
  rotate: number;
}

export interface StoneAttrs {
  shape: StoneShape;
  /** SVG viewBox width (always 110) */
  widthPx: number;
  /** SVG viewBox height (280 for arched/shouldered, 300 for obelisk) */
  heightPx: number;
  leanDeg: number;          // positive = right, negative = left
  lichenCount: number;
  lichenPatches: LichenPatch[];
  /** Y coordinate of the stone cap bottom edge (where text begins) */
  capBottomY: number;
}

/**
 * Derives all stable visual attributes for a stone from its URL and optional
 * firstSeenYear. The result is deterministic: same inputs → same outputs.
 */
export function getStoneAttrs(url: string, firstSeenYear?: number): StoneAttrs {
  const h = urlHash(url);

  // Shape: 3 types
  const shapeIdx = h % 3;
  const shapes: StoneShape[] = ['arched', 'shouldered', 'obelisk'];
  const shape = shapes[shapeIdx];

  // Fixed viewBox dimensions — wide enough for inscription text
  const widthPx = 110;
  const heightPx = shape === 'obelisk' ? 300 : 280;

  // Where the stone cap ends and text begins (varies by shape)
  const capBottomY = shape === 'obelisk' ? 72 : shape === 'arched' ? 60 : 54;

  // Lean: age-based, max 4 degrees, alternates direction
  const ageYears = firstSeenYear ? Math.max(0, 2025 - firstSeenYear) : 0;
  const leanMag  = Math.min(ageYears * 0.1, 4);
  const leanDir  = (h & 1) === 0 ? 1 : -1; // even hash → right, odd → left
  const leanDeg  = leanMag * leanDir;

  // Lichen patches: 1 patch per 20 years, max 4
  const lichenCount = Math.min(Math.floor(ageYears / 20), 4);

  // Lichen patches: deterministic, clustered near the stone base (lower third)
  const baseY = heightPx * 0.68; // start of lower third
  const lichenPatches: LichenPatch[] = Array.from({ length: lichenCount }, (_, i) => {
    const seed = (h >> (i * 5)) & 0xff;
    const seed2 = (h >> (i * 5 + 3)) & 0xff;
    const cx = 10 + (seed % (widthPx - 20));
    const cy = baseY + (seed2 % (heightPx * 0.25));
    const rx = 4 + (seed & 0x07);        // 4–11
    const ry = 2 + ((seed >> 3) & 0x03); // 2–5
    const rotate = (seed * 37) % 60 - 30; // -30 to +30 degrees
    return { cx, cy, rx, ry, rotate };
  });

  return { shape, widthPx, heightPx, capBottomY, leanDeg, lichenCount, lichenPatches };
}

/**
 * Returns the SVG path data for a stone outline.
 * w = viewBox width (110), h = viewBox height (280 or 300).
 * broken = no archive copy (jagged break across the cap).
 */
export function stonePath(shape: StoneShape, w: number, h: number, broken: boolean): string {
  const b = 5; // base inset (stone is slightly narrower at the foot)

  if (shape === 'arched') {
    const r = w / 2;
    if (broken) {
      const by = Math.round(h * 0.13);
      return [
        `M ${b} ${h}`,
        `L ${b} ${by + 6}`,
        `L ${w * 0.12} ${by - 5}`,
        `L ${w * 0.28} ${by + 4}`,
        `L ${w * 0.46} ${by - 7}`,
        `L ${w * 0.62} ${by + 3}`,
        `L ${w * 0.78} ${by - 4}`,
        `L ${w * 0.92} ${by + 5}`,
        `L ${w - b} ${by + 2}`,
        `L ${w - b} ${h} Z`,
      ].join(' ');
    }
    return [
      `M ${b} ${h}`,
      `L ${b} ${r}`,
      `A ${r - b} ${r - b} 0 0 1 ${w - b} ${r}`,
      `L ${w - b} ${h} Z`,
    ].join(' ');
  }

  if (shape === 'shouldered') {
    const s = w * 0.20;
    if (broken) {
      const by = Math.round(h * 0.12);
      return [
        `M ${b} ${h}`,
        `L ${b} ${by + 5}`,
        `L ${w * 0.15} ${by - 5}`,
        `L ${w * 0.33} ${by + 4}`,
        `L ${w * 0.52} ${by - 6}`,
        `L ${w * 0.70} ${by + 3}`,
        `L ${w * 0.86} ${by - 4}`,
        `L ${w - b} ${by + 6}`,
        `L ${w - b} ${h} Z`,
      ].join(' ');
    }
    return [
      `M ${b} ${h}`,
      `L ${b} ${s + 4}`,
      `L ${s} 4`,
      `L ${w - s} 4`,
      `L ${w - b} ${s + 4}`,
      `L ${w - b} ${h} Z`,
    ].join(' ');
  }

  // obelisk — tapered shaft, narrow pointed cap
  const topW = w * 0.35;
  const topX = (w - topW) / 2;
  if (broken) {
    const by = Math.round(h * 0.13);
    return [
      `M ${b} ${h}`,
      `L ${topX - 2} ${by + 5}`,
      `L ${topX + topW * 0.18} ${by - 6}`,
      `L ${topX + topW * 0.45} ${by + 3}`,
      `L ${topX + topW * 0.75} ${by - 5}`,
      `L ${topX + topW + 2} ${by + 6}`,
      `L ${w - b} ${h} Z`,
    ].join(' ');
  }
  return [
    `M ${b} ${h}`,
    `L ${topX} 14`,
    `L ${w / 2} 3`,
    `L ${topX + topW} 14`,
    `L ${w - b} ${h} Z`,
  ].join(' ');
}
