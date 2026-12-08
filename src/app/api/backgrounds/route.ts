import { NextResponse } from 'next/server';
import {
  loadAllBackgrounds,
  loadAllBackgroundFeatures,
} from '@/utils/backgroundDataLoader';
import {
  EmptyGameDataPrerenderError,
  refuseEmptyPrerender,
} from '@/utils/gameDataServer';

// Reads no request input, so the response is built once at `next build`.
export const dynamic = 'force-static';

export async function GET() {
  try {
    const [backgrounds, features] = await Promise.all([
      loadAllBackgrounds(),
      loadAllBackgroundFeatures(),
    ]);

    refuseEmptyPrerender(backgrounds.length, 'background');
    return NextResponse.json({
      backgrounds,
      features,
      total: backgrounds.length,
    });
  } catch (error) {
    if (error instanceof EmptyGameDataPrerenderError) throw error;
    console.error('Error loading backgrounds:', error);
    return NextResponse.json(
      { error: 'Failed to load background data' },
      { status: 500 }
    );
  }
}
