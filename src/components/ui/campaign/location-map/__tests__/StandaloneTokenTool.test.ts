import { describe, it, expect, vi, afterEach } from 'vitest';
import { Viewport } from '@fieldnotes/core';
import { GridConstraintService } from '@fieldnotes/vtt';

import {
  STANDALONE_TOKEN_KIND,
  STANDALONE_TOKEN_TOOL_NAME,
  StandaloneTokenTool,
  isStandaloneToken,
  stampStandaloneToken,
  tokenInitials,
  tokenLabelColor,
  type StandaloneTokenConfig,
} from '@/components/ui/campaign/location-map/StandaloneTokenTool';
import { TOKEN_ELEMENT_INDEX } from '@/components/ui/campaign/location-map/tokenSnap';
import { isCombatantToken } from '@/components/ui/campaign/dm-vtt/combatantToken';
import { movableTokenIdentity } from '@/components/ui/campaign/location-map/tokenIdentity';

import type {
  CanvasElement,
  PointerState,
  TextElement,
  ToolContext,
} from '@fieldnotes/core';

function fakeCtx(gridSize = 40) {
  const grid = new GridConstraintService(() => ({
    gridType: 'square',
    cellSize: gridSize,
    cellRadius: gridSize / 2,
    hexOrientation: 'pointy',
  }));
  const added: CanvasElement[] = [];
  const ctx = {
    camera: { screenToWorld: (p: { x: number; y: number }) => p },
    store: {
      add: vi.fn((el: CanvasElement) => {
        added.push(el);
        return el;
      }),
      remove: vi.fn(),
    },
    requestRender: vi.fn(),
    switchTool: vi.fn(),
    setSelection: vi.fn(),
    setCursor: vi.fn(),
    constraintService: {
      isActive: true,
      constrainPoint: grid.constrainPoint,
      getConstraintInfo: grid.getConstraintInfo,
      hasCapability: () => false,
      setActive: () => undefined,
    },
    activeLayerId: 'dm-layer',
  } as unknown as ToolContext;
  return { ctx, added };
}

const pointer = (x: number, y: number) => ({ x, y }) as PointerState;

const CONFIG: StandaloneTokenConfig = {
  label: 'Supply cart',
  color: '#ef4444',
  size: 2,
};

type Shape = CanvasElement & {
  shape: string;
  fillColor: string;
  size: { w: number; h: number };
  position: { x: number; y: number };
  index: string;
  tokenKind?: string;
  label?: string;
};

describe('tokenInitials', () => {
  it('keeps short labels, takes word initials, or two letters of one word', () => {
    expect(tokenInitials('Orc')).toBe('Orc');
    expect(tokenInitials('  A1 ')).toBe('A1');
    expect(tokenInitials('Supply cart')).toBe('SC');
    expect(tokenInitials('Cart 2')).toBe('C2');
    expect(tokenInitials('Big bad wolf pack')).toBe('BBW');
    expect(tokenInitials('Barrel')).toBe('Ba');
    expect(tokenInitials('   ')).toBe('');
  });
});

describe('tokenLabelColor', () => {
  it('uses dark ink on light fills and white on dark ones', () => {
    expect(tokenLabelColor('#ffffff')).toBe('#1a1a1a');
    expect(tokenLabelColor('#eab308')).toBe('#1a1a1a');
    expect(tokenLabelColor('#334155')).toBe('#ffffff');
    expect(tokenLabelColor('#3b82f6')).toBe('#ffffff');
    expect(tokenLabelColor('not-a-colour')).toBe('#ffffff');
  });
});

describe('stampStandaloneToken', () => {
  it('adds a grid-snapped ellipse sized to its footprint, plus a bound label', () => {
    const { ctx, added } = fakeCtx();
    const token = stampStandaloneToken(CONFIG, { x: 95, y: 95 }, ctx);

    expect(added).toHaveLength(2);
    const shape = added[0] as Shape;
    expect(shape).toBe(token);
    expect(shape.type).toBe('shape');
    expect(shape.shape).toBe('ellipse');
    expect(shape.fillColor).toBe('#ef4444');
    expect(shape.size).toEqual({ w: 80, h: 80 });
    // 2×2 footprint snaps to a grid intersection.
    expect(shape.position).toEqual({ x: 40, y: 40 });
    expect(shape.index).toBe(TOKEN_ELEMENT_INDEX);
    expect(shape.layerId).toBe('dm-layer');
    expect(shape.tokenKind).toBe(STANDALONE_TOKEN_KIND);
    expect(shape.label).toBe('Supply cart');

    const text = added[1] as TextElement;
    expect(text.type).toBe('text');
    expect(text.text).toBe('SC');
    expect(text.containerId).toBe(shape.id);
    expect(text.parentId).toBe(shape.id);
    expect(text.color).toBe('#ffffff');
    expect(text.index > TOKEN_ELEMENT_INDEX).toBe(true);
  });

  it('is not a combatant or movable token, so initiative, drawer and movement skip it', () => {
    const { ctx } = fakeCtx();
    const token = stampStandaloneToken(CONFIG, { x: 0, y: 0 }, ctx);
    expect(isStandaloneToken(token)).toBe(true);
    expect(isCombatantToken(token)).toBe(false);
    expect(movableTokenIdentity(token)).toBeNull();
  });

  it('falls back to the default label when the label is blank', () => {
    const { ctx, added } = fakeCtx();
    stampStandaloneToken({ ...CONFIG, label: '  ' }, { x: 0, y: 0 }, ctx);
    expect((added[0] as Shape).label).toBe('Token');
    expect((added[1] as TextElement).text).toBe('To');
  });
});

describe('StandaloneTokenTool', () => {
  it('places on tap, hands back to select and selects the new token', () => {
    const { ctx, added } = fakeCtx();
    const tool = new StandaloneTokenTool({ current: CONFIG });
    expect(tool.name).toBe(STANDALONE_TOKEN_TOOL_NAME);

    tool.onPointerDown(pointer(100, 100), ctx);
    tool.onPointerMove(pointer(103, 102));
    tool.onPointerUp(pointer(103, 102), ctx);

    expect(added).toHaveLength(2);
    expect(ctx.switchTool).toHaveBeenCalledWith('select');
    expect(ctx.setSelection).toHaveBeenCalledWith([added[0].id]);
  });

  it('reads the config ref at placement time', () => {
    const { ctx, added } = fakeCtx();
    const ref = { current: CONFIG };
    const tool = new StandaloneTokenTool(ref);
    ref.current = { label: 'Wolf', color: '#22c55e', size: 1 };

    tool.onPointerDown(pointer(10, 10), ctx);
    tool.onPointerUp(pointer(10, 10), ctx);

    const shape = added[0] as Shape;
    expect(shape.label).toBe('Wolf');
    expect(shape.fillColor).toBe('#22c55e');
    expect(shape.size.w).toBe(40);
  });

  it('places nothing on a drag', () => {
    const { ctx, added } = fakeCtx();
    const tool = new StandaloneTokenTool({ current: CONFIG });
    tool.onPointerDown(pointer(100, 100), ctx);
    tool.onPointerMove(pointer(140, 100));
    tool.onPointerUp(pointer(140, 100), ctx);
    expect(added).toHaveLength(0);
    expect(ctx.switchTool).not.toHaveBeenCalled();
  });
});

describe('standalone token persistence', () => {
  const containers: HTMLElement[] = [];
  afterEach(() => {
    for (const c of containers.splice(0)) c.remove();
  });

  function makeViewport(): Viewport {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    document.body.appendChild(container);
    containers.push(container);
    return new Viewport(container);
  }

  it('keeps its keys and bound label through exportJSON / loadJSON', () => {
    const source = makeViewport();
    const { ctx, added } = fakeCtx();
    stampStandaloneToken(CONFIG, { x: 0, y: 0 }, ctx);
    const layerId = source.layerManager.activeLayerId;
    source.transaction(() => {
      for (const el of added) source.store.add({ ...el, layerId });
    });

    const target = makeViewport();
    target.loadJSON(source.exportJSON());

    const loaded = target.store.getById(added[0].id);
    expect(loaded && isStandaloneToken(loaded)).toBe(true);
    expect((loaded as Shape).label).toBe('Supply cart');
    const text = target.store.getById(added[1].id) as TextElement | undefined;
    expect(text?.containerId).toBe(added[0].id);
    expect(text?.text).toBe('SC');

    source.destroy();
    target.destroy();
  });
});
