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
  /** SVG path coordinate width (always 110) */
  widthPx: number;
  /** SVG path coordinate height (280 for arched/shouldered, 300 for obelisk) */
  heightPx: number;
  leanDeg: number;          // positive = right, negative = left
  lichenCount: number;
  lichenPatches: LichenPatch[];
  /** Y coordinate of the stone cap bottom edge (where text begins) */
  capBottomY: number;
  /**
   * SVG viewBox string — wider and taller than the path coordinates so that:
   * - Rotation around bottom-centre doesn't clip at the sides (±22 horizontal pad)
   * - The wisp curl above the stone cap stays inside the box (70 units above y=0)
   * viewBox = "-22 -70 154 {heightPx + 70}"
   */
  viewBox: string;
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

  // Lichen: always 3–5 small patches when lichenCount > 0, clustered near the stone base.
  // Patches are small and irregular so they read as genuine lichen growth, not a badge.
  // We always generate a minimum of 3 patches for any "aged" stone — a single ellipse
  // is too clean and reads as decoration rather than weathering.
  const patchCount = lichenCount > 0 ? Math.min(3 + lichenCount, 5) : 0;
  const baseY = heightPx * 0.72; // anchor point in lower quarter
  const lichenPatches: LichenPatch[] = Array.from({ length: patchCount }, (_, i) => {
    // Different bit-ranges of the hash give each patch its own stable values
    const seed  = (h >>> (i * 7)) & 0x7f;       // 0–127
    const seed2 = (h >>> (i * 7 + 4)) & 0x7f;   // 0–127
    const seed3 = (h >>> (i * 11)) & 0x3f;       // 0–63
    // Cluster patches: anchor within the lower-left two-thirds of the stone face,
    // then jitter by seed so they overlap slightly (looks more natural)
    const anchorX = 14 + (seed % (widthPx - 28));
    const anchorY = baseY + (seed2 % (heightPx * 0.20));
    const jitterX = ((seed3 & 0x0f) - 7);  // ±7
    const jitterY = ((seed3 >> 4) - 3);    // ±3
    const cx = Math.max(6, Math.min(widthPx - 6, anchorX + jitterX));
    const cy = Math.max(baseY - 4, Math.min(heightPx - 6, anchorY + jitterY));
    const rx = 3 + (seed & 0x05);          // 3–7
    const ry = 2 + ((seed >> 2) & 0x03);   // 2–4
    const rotate = (seed * 41) % 70 - 35;  // -35 to +35 degrees
    return { cx, cy, rx, ry, rotate };
  });

  // ViewBox: 22 px horizontal pad on each side so lean rotation never clips;
  // 70 px above y=0 so the wisp curl clears the stone apex.
  const viewBox = `-22 -70 154 ${heightPx + 70}`;

  return { shape, widthPx, heightPx, capBottomY, leanDeg, lichenCount, lichenPatches, viewBox };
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
