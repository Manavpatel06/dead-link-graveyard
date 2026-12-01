/**
 * Derives stable visual attributes for a tombstone from its URL.
 * Pure function — no React imports — so it can be tested independently.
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

export interface StoneAttrs {
  shape: StoneShape;
  widthPx: number;         // SVG viewbox width (stone proportions)
  heightPx: number;        // SVG viewbox height (stone proportions)
  containerWidthPx: number; // DOM container width (220–300 px); SVG scales to fill this
  leanDeg: number;          // positive = right, negative = left
  lichenCount: number;
  lichenPositions: Array<{ cx: number; cy: number }>;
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

  // SVG viewbox size (determines stone proportions, not DOM size)
  // width 60–90, height 90–140
  const widthPx  = 60 + (h % 3) * 15; // 60, 75, 90
  const heightPx = 90 + ((h >> 2) % 4) * 14; // 90, 104, 118, 132 (approx)

  // DOM container width (220–300 px): what the browser actually lays out.
  // The SVG viewBox preserves its aspect ratio inside this width.
  const containerWidthPx = 220 + (h % 3) * 40; // 220, 260, 300

  // Lean: age-based, max 4 degrees, alternates direction
  const ageYears = firstSeenYear ? Math.max(0, 2025 - firstSeenYear) : 0;
  const leanMag  = Math.min(ageYears * 0.1, 4);
  const leanDir  = (h & 1) === 0 ? 1 : -1; // even hash → right, odd → left
  const leanDeg  = leanMag * leanDir;

  // Lichen: 1 spot per 20 years, max 4
  const lichenCount = Math.min(Math.floor(ageYears / 20), 4);

  // Lichen positions: deterministic, within the stone face
  const lichenPositions = Array.from({ length: lichenCount }, (_, i) => {
    const seed = (h >> (i * 4)) & 0xff;
    // Distribute across upper half of stone, within inner margins
    const cx = 12 + (seed % (widthPx - 24));
    const cy = 20 + ((seed >> 4) % (heightPx / 2 - 20));
    return { cx, cy };
  });

  return { shape, widthPx, heightPx, containerWidthPx, leanDeg, lichenCount, lichenPositions };
}

/**
 * Returns the SVG path data for a stone outline, given shape and dimensions.
 * Origin is top-left of the bounding box. The stone sits on the bottom edge.
 *
 * w = viewBox width, h = viewBox height, broken = broken top (lost link)
 */
export function stonePath(shape: StoneShape, w: number, h: number, broken: boolean): string {
  const b = 4; // base inset (the stone is slightly narrower at the foot)

  if (shape === 'arched') {
    // Semicircle top, straight sides
    const r = w / 2;
    if (broken) {
      // Jagged break across the top ~15% down
      const by = Math.round(h * 0.15);
      return [
        `M ${b} ${h}`,
        `L ${b} ${by + 6}`,
        `L ${w * 0.15} ${by - 4}`,
        `L ${w * 0.32} ${by + 3}`,
        `L ${w * 0.50} ${by - 6}`,
        `L ${w * 0.68} ${by + 2}`,
        `L ${w * 0.85} ${by - 3}`,
        `L ${w - b} ${by + 5}`,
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
    // Chamfered top corners — an 18th-century shouldered headstone
    const s = w * 0.22; // shoulder chamfer distance
    if (broken) {
      const by = Math.round(h * 0.14);
      return [
        `M ${b} ${h}`,
        `L ${b} ${by + 5}`,
        `L ${w * 0.18} ${by - 4}`,
        `L ${w * 0.38} ${by + 4}`,
        `L ${w * 0.55} ${by - 5}`,
        `L ${w * 0.72} ${by + 3}`,
        `L ${w * 0.88} ${by - 3}`,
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

  // obelisk — tapered, narrow top
  const topW = w * 0.4;
  const topX = (w - topW) / 2;
  if (broken) {
    const by = Math.round(h * 0.14);
    return [
      `M ${b} ${h}`,
      `L ${topX - 2} ${by + 5}`,
      `L ${topX + topW * 0.2} ${by - 5}`,
      `L ${topX + topW * 0.5} ${by + 2}`,
      `L ${topX + topW * 0.8} ${by - 4}`,
      `L ${topX + topW + 2} ${by + 6}`,
      `L ${w - b} ${h} Z`,
    ].join(' ');
  }
  return [
    `M ${b} ${h}`,
    `L ${topX} 8`,
    `L ${topX + topW * 0.5} 2`,
    `L ${topX + topW} 8`,
    `L ${w - b} ${h} Z`,
  ].join(' ');
}
