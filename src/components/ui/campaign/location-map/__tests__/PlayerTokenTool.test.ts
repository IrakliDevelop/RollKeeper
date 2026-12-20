import { describe, it, expect, vi, test } from 'vitest';
import { GridConstraintService, TemplateTool } from '@fieldnotes/vtt';
import {
  PlayerTokenTool,
  PlayerTemplateTool,
  tokenAvatarUrl,
} from '@/components/ui/campaign/location-map/PlayerTokenTool';
import {
  TOKEN_ELEMENT_INDEX,
  TEMPLATE_ELEMENT_INDEX,
} from '@/components/ui/campaign/location-map/tokenSnap';
import { fieldnotesElementRegistry } from '@/lib/fieldnotesVtt';

import type {
  CanvasElement,
  PointerState,
  ToolContext,
} from '@fieldnotes/core';

function fakeCtx(overrides: Record<string, unknown> = {}) {
  const {
    gridSize = 40,
    gridType = 'square',
    snapToGrid = false,
    ...contextOverrides
  } = overrides as {
    gridSize?: number;
    gridType?: 'square' | 'hex';
    snapToGrid?: boolean;
  };
  const grid = new GridConstraintService(() => ({
    gridType,
    cellSize: gridSize,
    cellRadius: gridSize / 2,
    hexOrientation: 'pointy',
  }));
  const added: CanvasElement[] = [];
  const elements: CanvasElement[] = [];
  const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const ctx = {
    camera: { screenToWorld: (p: { x: number; y: number }) => p },
    store: {
      add: vi.fn((el: CanvasElement) => {
        added.push(el);
        elements.push(el);
        return el;
      }),
      getAll: vi.fn(() => elements),
      getById: vi.fn((id: string) =>
        elements.find(element => element.id === id)
      ),
      update: vi.fn((id: string, patch: Record<string, unknown>) => {
        updates.push({ id, patch });
        const element = elements.find(candidate => candidate.id === id);
        if (element) Object.assign(element, patch);
      }),
      remove: vi.fn((id: string) => {
        const index = elements.findIndex(element => element.id === id);
        if (index >= 0) elements.splice(index, 1);
      }),
    },
    requestRender: vi.fn(),
    switchTool: vi.fn(),
    constraintService: {
      isActive: snapToGrid,
      constrainPoint: grid.constrainPoint,
      getConstraintInfo: grid.getConstraintInfo,
      hasCapability: () => false,
      setActive: () => undefined,
    },
    activeLayerId: 'player-1',
    elementRegistry: fieldnotesElementRegistry,
    ...contextOverrides,
  } as unknown as ToolContext;
  return { ctx, added, elements, updates };
}

const down = (x: number, y: number) => ({ x, y }) as PointerState;

describe('PlayerTokenTool sizing', () => {
  it('square grids: token fills one cell (gridSize px)', () => {
    const { ctx, added } = fakeCtx();
    const tool = new PlayerTokenTool(
      '#12855C',
      { current: null },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(100, 100), ctx);
    const el = added[0] as CanvasElement & { size?: { w: number } };
    expect(el.size?.w).toBe(40);
  });

  it('hex grids: token fills one cell = √3 × gridSize (SDK cell unit)', () => {
    const { ctx, added } = fakeCtx({ gridType: 'hex' });
    const tool = new PlayerTokenTool(
      '#12855C',
      { current: null },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(0, 0), ctx);
    const el = added[0] as CanvasElement & { size?: { w: number } };
    expect(el.size?.w).toBeCloseTo(Math.sqrt(3) * 40, 6);
  });

  it('avatar tokens size identically (image branch)', () => {
    const { ctx, added } = fakeCtx({ gridType: 'hex' });
    const tool = new PlayerTokenTool(
      '#12855C',
      {
        current: 'https://x/avatar.png',
      },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(0, 0), ctx);
    const el = added[0] as CanvasElement & {
      size?: { w: number };
      type: string;
    };
    expect(el.type).toBe('image');
    expect(el.size?.w).toBeCloseTo(Math.sqrt(3) * 40, 6);
  });

  it('stamps characterId + tokenKind player on image tokens', () => {
    const { ctx, added } = fakeCtx();
    const tool = new PlayerTokenTool(
      '#ef4444',
      { current: 'https://x/a.png' },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(0, 0), ctx);
    const el = added[0] as unknown as {
      characterId?: string;
      tokenKind?: string;
    };
    expect(el.characterId).toBe('char-1');
    expect(el.tokenKind).toBe('player');
  });

  it('stamps the keys on the ellipse fallback too', () => {
    const { ctx, added } = fakeCtx();
    const tool = new PlayerTokenTool(
      '#ef4444',
      { current: null },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(0, 0), ctx);
    const el = added[0] as unknown as {
      characterId?: string;
      tokenKind?: string;
    };
    expect(el.characterId).toBe('char-1');
    expect(el.tokenKind).toBe('player');
  });

  it('centers the token in the CELL on square grids (not the old four-cell intersection)', () => {
    const { ctx, added } = fakeCtx({ snapToGrid: true });
    const tool = new PlayerTokenTool(
      '#12855C',
      { current: null },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(55, 70), ctx);
    const el = added[0] as CanvasElement & {
      position?: { x: number; y: number };
      size?: { w: number; h: number };
    };
    // cell (40,40)-(80,80) center is (60,60); one-cell size is 40 → position
    // is the center minus half the size.
    expect(el.size).toEqual({ w: 40, h: 40 });
    expect(el.position).toEqual({ x: 40, y: 40 });
  });

  it('stamps TOKEN_ELEMENT_INDEX on the ellipse fallback (guarantees paint above the map background)', () => {
    const { ctx, added } = fakeCtx();
    const tool = new PlayerTokenTool(
      '#12855C',
      { current: null },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(0, 0), ctx);
    const el = added[0] as CanvasElement & { index?: string };
    expect(el.index).toBe(TOKEN_ELEMENT_INDEX);
  });

  it('stamps TOKEN_ELEMENT_INDEX on avatar image tokens too', () => {
    const { ctx, added } = fakeCtx();
    const tool = new PlayerTokenTool(
      '#12855C',
      { current: 'https://x/a.png' },
      { current: 'char-1' }
    );
    tool.onPointerDown(down(0, 0), ctx);
    const el = added[0] as CanvasElement & { index?: string };
    expect(el.index).toBe(TOKEN_ELEMENT_INDEX);
  });

  it('does not place a second token when the DM has already placed this character', () => {
    const { ctx, added, elements } = fakeCtx();
    const partyToken = {
      id: 'party-1',
      tokenKind: 'combatant',
      characterId: 'char-1',
      entityId: 'actor-1',
    } as unknown as CanvasElement;
    elements.push(partyToken);
    const tool = new PlayerTokenTool(
      '#12855C',
      { current: null },
      { current: 'char-1' }
    );

    tool.onPointerDown(down(10, 10), ctx);

    expect(added).toHaveLength(0);
    expect(ctx.switchTool).toHaveBeenCalledWith('select');
  });

  it('places an unstamped token when no characterId is known', () => {
    const { ctx, added } = fakeCtx();
    const tool = new PlayerTokenTool(
      '#ef4444',
      { current: null },
      { current: null }
    );
    tool.onPointerDown(down(0, 0), ctx);
    const el = added[0] as unknown as {
      characterId?: string;
      tokenKind?: string;
    };
    expect(el.characterId).toBeUndefined();
    expect(el.tokenKind).toBeUndefined();
  });
});

describe('PlayerTemplateTool index stamping', () => {
  it('stamps TEMPLATE_ELEMENT_INDEX on the newly created template, leaving pre-existing elements untouched', () => {
    const { ctx, elements, updates } = fakeCtx();
    const preExisting = {
      id: 'existing-1',
      type: 'extension',
      extensionType: 'vtt:template',
    } as unknown as CanvasElement;
    elements.push(preExisting);

    // The VTT base class commits the template on pointer-up.
    const spy = vi
      .spyOn(TemplateTool.prototype, 'onPointerUp')
      .mockImplementation((_state, c) => {
        c.store.add({
          id: 'new-template-1',
          type: 'extension',
          extensionType: 'vtt:template',
        } as unknown as CanvasElement);
      });

    const tool = new PlayerTemplateTool();
    tool.onPointerUp(down(10, 10), ctx);

    expect(updates).toEqual([
      { id: 'new-template-1', patch: { index: TEMPLATE_ELEMENT_INDEX } },
    ]);

    spy.mockRestore();
  });

  it.each(['mouse', 'touch', 'pen'] as const)(
    'keeps drag-to-resize as one completed gesture for %s pointers',
    pointerType => {
      const { ctx, elements, updates } = fakeCtx();
      const tool = new PlayerTemplateTool({ templateShape: 'circle' });
      const pointer = (x: number, y: number) =>
        ({ x, y, pointerType }) as PointerState;

      tool.onPointerDown(pointer(0, 0), ctx);
      tool.onPointerMove(pointer(80, 0), ctx);
      tool.onPointerUp(pointer(80, 0), ctx);

      expect(elements).toHaveLength(1);
      expect(elements[0]).toMatchObject({
        type: 'extension',
        extensionType: 'vtt:template',
        data: { radius: 80 },
        index: TEMPLATE_ELEMENT_INDEX,
      });
      expect(updates).toContainEqual({
        id: elements[0].id,
        patch: { index: TEMPLATE_ELEMENT_INDEX },
      });
      expect(ctx.switchTool).toHaveBeenCalledWith('select');
    }
  );
});

describe('tokenAvatarUrl', () => {
  test('accepts http(s) URLs', () => {
    expect(tokenAvatarUrl('https://example.com/a.png')).toBe(
      'https://example.com/a.png'
    );
    expect(tokenAvatarUrl('http://example.com/a.png')).toBe(
      'http://example.com/a.png'
    );
  });

  test('accepts root-relative paths (bestiary token route)', () => {
    expect(tokenAvatarUrl('/api/bestiary/token/XMM/Zombie')).toBe(
      '/api/bestiary/token/XMM/Zombie'
    );
  });

  test('rejects protocol-relative URLs — external host, not our origin', () => {
    expect(tokenAvatarUrl('//evil.example/a.png')).toBeNull();
  });

  test('rejects data URLs, garbage, and undefined', () => {
    expect(tokenAvatarUrl('data:image/png;base64,AAAA')).toBeNull();
    expect(tokenAvatarUrl('not a url')).toBeNull();
    expect(tokenAvatarUrl(undefined)).toBeNull();
    expect(tokenAvatarUrl('')).toBeNull();
  });

  test('rejects backslash and control-char tricks that resolve off-origin', () => {
    expect(tokenAvatarUrl('/\\evil.example/a.png')).toBeNull();
    expect(tokenAvatarUrl('/\t/evil.example/a.png')).toBeNull();
    expect(tokenAvatarUrl('/\n/evil.example/a.png')).toBeNull();
  });
});
