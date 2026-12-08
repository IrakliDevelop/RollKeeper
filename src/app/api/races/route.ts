import { NextResponse } from 'next/server';
import { loadAllRaces } from '@/utils/raceDataLoader';
import {
  EmptyGameDataPrerenderError,
  refuseEmptyPrerender,
} from '@/utils/gameDataServer';

// Reads no request input, so the response is built once at `next build`.
export const dynamic = 'force-static';

export async function GET() {
  try {
    const races = await loadAllRaces();
    refuseEmptyPrerender(races.length, 'race');
    return NextResponse.json(races);
  } catch (error) {
    if (error instanceof EmptyGameDataPrerenderError) throw error;
    console.error('Error loading races:', error);
    return NextResponse.json(
      { error: 'Failed to load races' },
      { status: 500 }
    );
  }
}
