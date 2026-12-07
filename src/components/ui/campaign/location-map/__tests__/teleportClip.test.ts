import { describe, expect, it } from 'vitest';
import { MIST_PALETTE, TELEPORT_MS, teleportClip } from '../teleportClip';

const R = 20;
const FROM = { x: 0, y: 0 };
const FAR = { x: 200, y: 0 };
const NEAR = { x: 30, y: 0 };

interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
}

/** A context that records method calls and property assignments in order. */
function recordingContext() {
  const calls: Call[] = [];
  const assigned: Record<string, unknown[]> = {};
  const gradient = (kind: string) => {
    const stops: string[] = [];
    return {
      kind,
      stops,
      addColorStop: (_: number, c: string) => stops.push(c),
    };
  };
  const gradients: ReturnType<typeof gradient>[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_target, prop) => {
        const name = String(prop);
        if (name === 'createRadialGradient' || name === 'createLinearGradient')
          return () => {
            const g = gradient(name);
            gradients.push(g);
            return g;
          };
        return (...args: unknown[]) => calls.push({ name, args });
      },
      set: (_target, prop, value) => {
        (assigned[String(prop)] ??= []).push(value);
        return true;
      },
    }
  ) as CanvasRenderingContext2D;
  const count = (name: string) => calls.filter(c => c.name === name).length;
  return { ctx, calls, assigned, gradients, count };
}

function drawAt(
  elapsed: number,
  options: { dark: boolean; to?: { x: number; y: number } }
) {
  const rec = recordingContext();
  teleportClip(FROM, options.to ?? FAR, R, { dark: options.dark }).draw(
    rec.ctx,
    elapsed
  );
  return rec;
}

const PALETTE = new Set<string>(Object.values(MIST_PALETTE));

describe('teleportClip', () => {
  it('lasts 900 ms and bounds both centres by 2.8 radii', () => {
    const clip = teleportClip({ x: 100, y: 50 }, { x: 180, y: 10 }, R, {
      dark: true,
    });
    expect(TELEPORT_MS).toBe(900);
    expect(clip.duration).toBe(900);
    expect(clip.bounds).toEqual({ x: 44, y: -46, w: 192, h: 152 });
  });

  it('flashes and bursts only at the origin at 20 ms', () => {
    const { calls } = drawAt(20, { dark: true });
    const arcs = calls.filter(c => c.name === 'arc');
    expect(arcs.length).toBeGreaterThan(0);
    // Every shape is centred on or around the origin; nothing near the destination yet.
    for (const arc of arcs)
      expect(Math.abs(arc.args[0] as number)).toBeLessThan(3 * R);
  });

  it('draws at both ends with a streak between them at 200 ms', () => {
    const { calls, gradients } = drawAt(200, { dark: true });
    const xs = calls
      .filter(c => c.name === 'arc')
      .map(c => c.args[0] as number);
    expect(xs.some(x => x < 3 * R)).toBe(true);
    expect(xs.some(x => x > FAR.x - 3 * R)).toBe(true);
    expect(gradients.some(g => g.kind === 'createLinearGradient')).toBe(true);
  });

  it('skips the streak when the jump is shorter than two token radii', () => {
    const { gradients, count } = drawAt(200, { dark: true, to: NEAR });
    expect(gradients.some(g => g.kind === 'createLinearGradient')).toBe(false);
    expect(count('moveTo')).toBe(0);
  });

  it('settles into a halo with four glints at the destination only', () => {
    const { calls, assigned } = drawAt(700, { dark: true });
    const arcs = calls.filter(c => c.name === 'arc');
    for (const arc of arcs)
      expect(Math.abs((arc.args[0] as number) - FAR.x)).toBeLessThan(2 * R);
    expect(
      assigned.fillStyle?.filter(c => c === MIST_PALETTE.accent)
    ).toHaveLength(4);
  });

  it('draws nothing once the clip has ended', () => {
    expect(drawAt(TELEPORT_MS, { dark: true }).count('arc')).toBe(0);
  });

  it.each([true, false])(
    'uses only palette colours and no filters or shadows (dark: %s)',
    dark => {
      for (const elapsed of [10, 120, 300, 500, 800]) {
        const { assigned, gradients } = drawAt(elapsed, { dark });
        for (const key of ['fillStyle', 'strokeStyle'])
          for (const value of assigned[key] ?? [])
            if (typeof value === 'string') expect(PALETTE).toContain(value);
        for (const g of gradients)
          for (const stop of g.stops)
            expect(PALETTE.has(stop) || stop.endsWith(', 0)')).toBe(true);
        expect(assigned.filter).toBeUndefined();
        expect(assigned.shadowBlur).toBeUndefined();
      }
    }
  );

  it('stacks the core with lighter on felt and never on paper', () => {
    expect(
      drawAt(100, { dark: true }).assigned.globalCompositeOperation
    ).toContain('lighter');
    expect(
      drawAt(100, { dark: false }).assigned.globalCompositeOperation ?? []
    ).not.toContain('lighter');
  });

  it('draws the rim harder on paper than on felt', () => {
    const rimAlpha = (dark: boolean) =>
      drawAt(300, { dark }).assigned.globalAlpha;
    // The first assignment of a ring is its rim pass: 1.0 × rim alpha.
    expect(rimAlpha(false)).toContain(0.6);
    expect(rimAlpha(true)).toContain(0.35);
  });

  it('draws the same frame twice for the same elapsed time', () => {
    const a = drawAt(333, { dark: true }).calls;
    const b = drawAt(333, { dark: true }).calls;
    expect(a).toEqual(b);
  });
});
