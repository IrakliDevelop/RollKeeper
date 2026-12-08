import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '../route';
import { NextRequest } from 'next/server';
import type { ProcessedSpell } from '@/types/spells';

vi.mock('@/utils/spellDataLoader', () => ({
  loadAllSpells: vi.fn(),
}));

import { loadAllSpells } from '@/utils/spellDataLoader';

const mockSpells = [
  { id: 'fireball-phb', name: 'Fireball', level: 3, school: 'V' },
  { id: 'shield-phb', name: 'Shield', level: 1, school: 'A' },
  { id: 'magic-missile-phb', name: 'Magic Missile', level: 1, school: 'V' },
];

describe('GET /api/spells', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadAllSpells).mockResolvedValue(
      mockSpells as unknown as ProcessedSpell[]
    );
  });

  it('returns all spells with total and hasMore false', async () => {
    const req = new NextRequest('http://localhost/api/spells');

    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.spells).toHaveLength(3);
    expect(data.total).toBe(3);
    expect(data.hasMore).toBe(false);
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=300, s-maxage=86400'
    );
  });

  it('applies pagination with limit and offset', async () => {
    const req = new NextRequest('http://localhost/api/spells?limit=2&offset=0');

    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.spells).toHaveLength(2);
    expect(data.spells[0].name).toBe('Fireball');
    expect(data.spells[1].name).toBe('Shield');
    expect(data.total).toBe(3);
    expect(data.hasMore).toBe(true);
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=300, s-maxage=86400'
    );
  });

  it('returns remaining spells with offset', async () => {
    const req = new NextRequest('http://localhost/api/spells?limit=2&offset=2');

    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.spells).toHaveLength(1);
    expect(data.spells[0].name).toBe('Magic Missile');
    expect(data.total).toBe(3);
    expect(data.hasMore).toBe(false);
  });

  it('filters to repeated exact names for lightweight rules lookups', async () => {
    const req = new NextRequest(
      'http://localhost/api/spells?name=Shield&name=Magic%20Missile'
    );

    const res = await GET(req);
    const data = await res.json();

    expect(data.spells.map((spell: ProcessedSpell) => spell.name)).toEqual([
      'Shield',
      'Magic Missile',
    ]);
    expect(data.total).toBe(2);
  });

  it('returns hasMore false when paginated results reach the end exactly', async () => {
    const req = new NextRequest('http://localhost/api/spells?limit=3&offset=0');

    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.spells).toHaveLength(3);
    expect(data.total).toBe(3);
    expect(data.hasMore).toBe(false);
  });

  it('sends no Cache-Control when the loader found no spells', async () => {
    vi.mocked(loadAllSpells).mockResolvedValueOnce([]);

    const res = await GET(new NextRequest('http://localhost/api/spells'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ spells: [], total: 0, hasMore: false });
    expect(res.headers.get('cache-control')).toBeNull();
  });

  it('caches an empty name lookup when the spell list itself loaded', async () => {
    const res = await GET(
      new NextRequest('http://localhost/api/spells?name=Nonexistent')
    );

    expect(await res.json()).toEqual({ spells: [], total: 0, hasMore: false });
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=300, s-maxage=86400'
    );
  });

  it('returns 500 on loader error', async () => {
    vi.mocked(loadAllSpells).mockRejectedValueOnce(
      new Error('Disk read failed')
    );

    const req = new NextRequest('http://localhost/api/spells');

    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(500);
    expect(data.error).toBe('Failed to load spell data');
    expect(res.headers.get('cache-control')).toBeNull();
  });
});
