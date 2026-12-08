import { NextRequest, NextResponse } from 'next/server';
import { GAME_DATA_CACHE_CONTROL } from '@/utils/gameDataServer';
import { loadAllSpells } from '@/utils/spellDataLoader';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = searchParams.get('limit');
    const offset = searchParams.get('offset');
    const requestedNames = new Set(
      searchParams.getAll('name').map(name => name.trim().toLowerCase())
    );

    // Load all spell data
    const allSpells = await loadAllSpells();
    const spells =
      requestedNames.size > 0
        ? allSpells.filter(spell =>
            requestedNames.has(spell.name.toLowerCase())
          )
        : allSpells;

    // Apply pagination if requested
    if (limit && offset) {
      const limitNum = parseInt(limit, 10);
      const offsetNum = parseInt(offset, 10);
      const paginatedSpells = spells.slice(offsetNum, offsetNum + limitNum);

      return NextResponse.json(
        {
          spells: paginatedSpells,
          total: spells.length,
          hasMore: offsetNum + limitNum < spells.length,
        },
        { headers: { 'Cache-Control': GAME_DATA_CACHE_CONTROL } }
      );
    }

    // Return all spells
    return NextResponse.json(
      {
        spells,
        total: spells.length,
        hasMore: false,
      },
      { headers: { 'Cache-Control': GAME_DATA_CACHE_CONTROL } }
    );
  } catch (error) {
    console.error('Error loading spells:', error);
    return NextResponse.json(
      { error: 'Failed to load spell data' },
      { status: 500 }
    );
  }
}
