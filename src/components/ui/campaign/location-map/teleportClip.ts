import type { Point } from '@fieldnotes/core';
import type { Clip } from './clipRunner';

/** Total length of the teleport effect in milliseconds. */
export const TELEPORT_MS = 900;

/**
 * Silver-violet mist. A dark rim and a near-white core around a violet body,
 * so the effect keeps contrast on the paper board, the felt boards and map
 * art in between. Teal glints are the only accent.
 */
export const MIST_PALETTE = {
  rim: '#2e1065',
  body: '#7c3aed',
  glow: '#c4b5fd',
  core: '#f5f0ff',
  accent: '#2dd4bf',
} as const;

export interface TeleportClipOptions {
  /** A felt (dark) board; false for the paper board. */
  readonly dark: boolean;
}

const MOTES = 14;
const MOTE_STEP = (2 * Math.PI) / MOTES;
/** Scatter motes drawn in the accent colour. */
const ACCENT_MOTES = new Set([0, 5, 10]);
const WISPS = 6;
const GLINTS = 4;
/** Below this distance (in token radii) the path streak is skipped. */
const STREAK_MIN_RADII = 2;
/** Padding around both centres that covers every layer, in token radii. */
const PAD_RADII = 2.8;

/** Progress through [start, end), or null outside it. */
function phase(t: number, start: number, end: number): number | null {
  if (t < start || t >= end) return null;
  return (t - start) / (end - start);
}

const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeInOut = (p: number) =>
  p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
/** Fixed ±20° jitter per mote, so every frame of a clip is identical. */
const jitter = (i: number) => ((((i * 7919) % 41) - 20) * Math.PI) / 180;

interface Ink {
  readonly dark: boolean;
  /** Opacity of the dark rim pass: strong on paper, light on felt. */
  readonly rimAlpha: number;
  /** Mote fill: the light glow on felt, the violet body on paper. */
  readonly moteFill: string;
}

function strokeRing(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  centre: Point,
  radius: number,
  width: number,
  alpha: number,
  r: number
): void {
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius, 0, 2 * Math.PI);
  ctx.globalAlpha = alpha * ink.rimAlpha;
  ctx.strokeStyle = MIST_PALETTE.rim;
  ctx.lineWidth = width + r * 0.08;
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = MIST_PALETTE.body;
  ctx.lineWidth = width;
  ctx.stroke();
}

function mote(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  fill: string,
  r: number
): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.globalAlpha = alpha * ink.rimAlpha;
  ctx.strokeStyle = MIST_PALETTE.rim;
  ctx.lineWidth = r * 0.03;
  ctx.stroke();
}

/** A soft disc from `inner` colour at the centre to transparent at `radius`. */
function glowDisc(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  centre: Point,
  radius: number,
  coreStop: number,
  alpha: number
): void {
  if (radius <= 0) return;
  const gradient = ctx.createRadialGradient(
    centre.x,
    centre.y,
    0,
    centre.x,
    centre.y,
    radius
  );
  gradient.addColorStop(0, MIST_PALETTE.core);
  gradient.addColorStop(coreStop, MIST_PALETTE.glow);
  gradient.addColorStop(1, 'rgba(196, 181, 253, 0)');
  ctx.globalAlpha = alpha;
  // Lets the core stack toward white on felt; on paper it would wash out.
  if (ink.dark) ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}

function drawOrigin(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  from: Point,
  t: number,
  r: number
): void {
  const flash = phase(t, 0, 160);
  if (flash !== null)
    glowDisc(ctx, ink, from, 1.3 * r * easeOut(flash), 0.35, 0.9 * (1 - flash));

  const burst = phase(t, 0, 560);
  if (burst !== null)
    strokeRing(
      ctx,
      ink,
      from,
      r * lerp(0.7, 2.2, easeOut(burst)),
      r * lerp(0.16, 0.04, burst),
      1 - burst * burst,
      r
    );

  const scatter = phase(t, 40, 600);
  if (scatter === null) return;
  const distance = r * lerp(0.6, 2.5, easeOut(scatter));
  const radius = r * lerp(0.14, 0.05, scatter);
  const alpha = 1 - scatter * scatter;
  for (let i = 0; i < MOTES; i++) {
    const angle = i * MOTE_STEP + jitter(i) + scatter * 0.3;
    const fill = ACCENT_MOTES.has(i) ? MIST_PALETTE.accent : ink.moteFill;
    mote(
      ctx,
      ink,
      from.x + Math.cos(angle) * distance,
      from.y + Math.sin(angle) * distance,
      radius,
      alpha,
      fill,
      r
    );
  }
}

function drawStreak(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  from: Point,
  to: Point,
  t: number,
  r: number
): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < STREAK_MIN_RADII * r) return;
  const window = phase(t, 60, 460);
  if (window === null) return;
  const nx = -dy / length;
  const ny = dx / length;
  const head = easeOut(Math.min(1, (t - 60) / 220));
  const tail = easeOut(Math.max(0, Math.min(1, (t - 140) / 320)));
  const fade = 1 - window * window;

  // The tapered line stays faint; the shed wisps carry the path.
  if (head > tail) {
    const hx = lerp(from.x, to.x, head);
    const hy = lerp(from.y, to.y, head);
    const half = 0.15 * r;
    const gradient = ctx.createLinearGradient(
      lerp(from.x, to.x, tail),
      lerp(from.y, to.y, tail),
      hx,
      hy
    );
    gradient.addColorStop(0, MIST_PALETTE.body);
    gradient.addColorStop(1, MIST_PALETTE.glow);
    ctx.beginPath();
    ctx.moveTo(lerp(from.x, to.x, tail), lerp(from.y, to.y, tail));
    ctx.lineTo(hx + nx * half, hy + ny * half);
    ctx.lineTo(hx - nx * half, hy - ny * half);
    ctx.closePath();
    ctx.globalAlpha = 0.7 * fade * ink.rimAlpha;
    ctx.strokeStyle = MIST_PALETTE.rim;
    ctx.lineWidth = r * 0.06;
    ctx.stroke();
    ctx.globalAlpha = 0.35 * fade;
    ctx.fillStyle = gradient;
    ctx.fill();
  }

  for (let k = 1; k <= WISPS; k++) {
    const at = k / (WISPS + 1);
    if (head < at) continue;
    // Each wisp is shed when the head passes it, then drifts sideways.
    const shed = 60 + 220 * (1 - Math.cbrt(1 - at));
    const age = phase(t, shed, shed + 320);
    if (age === null) continue;
    const side = (k % 2 === 0 ? 1 : -1) * 0.45 * r * easeOut(age);
    mote(
      ctx,
      ink,
      lerp(from.x, to.x, at) + nx * side,
      lerp(from.y, to.y, at) + ny * side,
      r * lerp(0.1, 0.05, age),
      0.7 * (1 - age),
      ink.moteFill,
      r
    );
  }
}

function drawDestination(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  to: Point,
  t: number,
  r: number
): void {
  const bloom = phase(t, 60, 420);
  if (bloom !== null) {
    // Peaks at 160 ms: 100 ms up, 260 ms down.
    const rise = 100 / 360;
    const level = bloom < rise ? bloom / rise : 1 - (bloom - rise) / (1 - rise);
    glowDisc(ctx, ink, to, 1.8 * r, 0.22, 0.55 * level);
  }

  const gather = phase(t, 100, 560);
  if (gather !== null) {
    const eased = easeInOut(gather);
    const fadeIn = Math.min(1, gather / 0.15);
    strokeRing(
      ctx,
      ink,
      to,
      r * lerp(2.4, 1.05, eased),
      r * lerp(0.05, 0.14, gather),
      fadeIn,
      r
    );
    const distance = r * lerp(2.4, 1.1, eased);
    const radius = r * lerp(0.08, 0.12, gather);
    for (let i = 0; i < MOTES; i++) {
      const angle =
        i * MOTE_STEP + jitter(i + MOTES) + (1 - eased) * (Math.PI / 2);
      mote(
        ctx,
        ink,
        to.x + Math.cos(angle) * distance,
        to.y + Math.sin(angle) * distance,
        radius,
        Math.min(1, gather / 0.2),
        ink.moteFill,
        r
      );
    }
  }

  const settle = phase(t, 560, TELEPORT_MS);
  if (settle === null) return;
  const alpha = 1 - settle;
  strokeRing(ctx, ink, to, 1.05 * r, 0.12 * r, alpha, r);
  ctx.beginPath();
  ctx.arc(to.x, to.y, 1.05 * r, 0, 2 * Math.PI);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = MIST_PALETTE.glow;
  ctx.lineWidth = 0.04 * r;
  ctx.stroke();
  const out = r * lerp(1.05, 1.6, easeOut(settle));
  for (let i = 0; i < GLINTS; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    mote(
      ctx,
      ink,
      to.x + Math.cos(angle) * out,
      to.y + Math.sin(angle) * out,
      0.07 * r,
      alpha,
      MIST_PALETTE.accent,
      r
    );
  }
}

/**
 * Silver-violet mist: a flash, a bursting ring and scattering motes where the
 * token left; a faint streak that sheds wisps along the path; a bloom, a
 * gathering ring and converging motes where it landed, settling into a halo
 * just outside the token. `r` is the token's half-width.
 */
export function teleportClip(
  from: Point,
  to: Point,
  r: number,
  options: TeleportClipOptions
): Clip {
  const ink: Ink = {
    dark: options.dark,
    rimAlpha: options.dark ? 0.35 : 0.6,
    moteFill: options.dark ? MIST_PALETTE.glow : MIST_PALETTE.body,
  };
  const pad = r * PAD_RADII;
  const x = Math.min(from.x, to.x) - pad;
  const y = Math.min(from.y, to.y) - pad;
  return {
    duration: TELEPORT_MS,
    bounds: {
      x,
      y,
      w: Math.max(from.x, to.x) + pad - x,
      h: Math.max(from.y, to.y) + pad - y,
    },
    draw(ctx, elapsed) {
      ctx.lineCap = 'round';
      drawOrigin(ctx, ink, from, elapsed, r);
      drawStreak(ctx, ink, from, to, elapsed, r);
      drawDestination(ctx, ink, to, elapsed, r);
    },
  };
}
