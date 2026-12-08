import { NextResponse } from 'next/server';
import { loadAllWeapons } from '@/utils/weaponDataLoader';
import {
  EmptyGameDataPrerenderError,
  refuseEmptyPrerender,
} from '@/utils/gameDataServer';

// Reads no request input, so the response is built once at `next build`.
export const dynamic = 'force-static';

export async function GET() {
  try {
    const items = await loadAllWeapons();
    refuseEmptyPrerender(items.length, 'weapon');
    return NextResponse.json({ items, total: items.length });
  } catch (error) {
    if (error instanceof EmptyGameDataPrerenderError) throw error;
    console.error('Error loading weapons:', error);
    return NextResponse.json(
      { error: 'Failed to load weapon data' },
      { status: 500 }
    );
  }
}
