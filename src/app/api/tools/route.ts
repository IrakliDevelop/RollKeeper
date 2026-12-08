import { NextResponse } from 'next/server';
import {
  EmptyGameDataPrerenderError,
  readItemsBaseJson,
  refuseEmptyPrerender,
} from '@/utils/gameDataServer';

interface BaseItem {
  name: string;
  type: string;
  source: string;
}

interface ItemsBaseJson {
  baseitem: BaseItem[];
}

// Reads no request input, so the response is built once at `next build`.
export const dynamic = 'force-static';

export async function GET() {
  try {
    const data = (await readItemsBaseJson()) as ItemsBaseJson;

    const seen = new Map<string, string>();

    const artisans: string[] = [];
    const instruments: string[] = [];

    for (const item of data.baseitem) {
      const isAT = item.type === 'AT' || item.type === 'AT|XPHB';
      const isINS = item.type === 'INS' || item.type === 'INS|XPHB';
      if (!isAT && !isINS) continue;

      const key = item.name.toLowerCase();
      const existing = seen.get(key);
      if (existing) {
        // Prefer PHB source over others for deduplication
        if (item.source !== 'PHB') continue;
      }
      seen.set(key, item.source);

      const list = isAT ? artisans : instruments;
      if (!existing) {
        list.push(item.name);
      } else if (item.source === 'PHB') {
        // Replace the non-PHB entry
        const targetList = isAT ? artisans : instruments;
        const idx = targetList.findIndex(n => n.toLowerCase() === key);
        if (idx >= 0) targetList[idx] = item.name;
      }
    }

    refuseEmptyPrerender(artisans.length + instruments.length, 'tool');
    return NextResponse.json({
      artisans: artisans.sort(),
      instruments: instruments.sort(),
    });
  } catch (error) {
    if (error instanceof EmptyGameDataPrerenderError) throw error;
    console.error('Error loading tools data:', error);
    return NextResponse.json(
      { error: 'Failed to load tools data' },
      { status: 500 }
    );
  }
}
