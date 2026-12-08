import { NextResponse } from 'next/server';
import { loadAllSenses } from '@/utils/sensesDataLoader';
import {
  EmptyGameDataPrerenderError,
  refuseEmptyPrerender,
} from '@/utils/gameDataServer';

// Reads no request input, so the response is built once at `next build`.
export const dynamic = 'force-static';

export async function GET() {
  try {
    const senses = await loadAllSenses();

    refuseEmptyPrerender(senses.length, 'sense');
    return NextResponse.json({
      senses,
      total: senses.length,
    });
  } catch (error) {
    if (error instanceof EmptyGameDataPrerenderError) throw error;
    console.error('Error loading senses:', error);
    return NextResponse.json(
      { error: 'Failed to load senses data' },
      { status: 500 }
    );
  }
}
