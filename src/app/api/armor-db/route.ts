import { NextResponse } from 'next/server';
import { loadAllArmors } from '@/utils/armorDataLoader';
import {
  EmptyGameDataPrerenderError,
  refuseEmptyPrerender,
} from '@/utils/gameDataServer';

// Reads no request input, so the response is built once at `next build`.
export const dynamic = 'force-static';

export async function GET() {
  try {
    const items = await loadAllArmors();
    refuseEmptyPrerender(items.length, 'armor');
    return NextResponse.json({ items, total: items.length });
  } catch (error) {
    if (error instanceof EmptyGameDataPrerenderError) throw error;
    console.error('Error loading armors:', error);
    return NextResponse.json(
      { error: 'Failed to load armor data' },
      { status: 500 }
    );
  }
}
