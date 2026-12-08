import { NextResponse } from 'next/server';
import { loadAllFeats } from '@/utils/featDataLoader';
import {
  EmptyGameDataPrerenderError,
  refuseEmptyPrerender,
} from '@/utils/gameDataServer';

// Reads no request input, so the response is built once at `next build`.
export const dynamic = 'force-static';

export async function GET() {
  try {
    const feats = await loadAllFeats();

    refuseEmptyPrerender(feats.length, 'feat');
    return NextResponse.json({
      feats,
      total: feats.length,
    });
  } catch (error) {
    if (error instanceof EmptyGameDataPrerenderError) throw error;
    console.error('Error loading feats:', error);
    return NextResponse.json(
      { error: 'Failed to load feat data' },
      { status: 500 }
    );
  }
}
