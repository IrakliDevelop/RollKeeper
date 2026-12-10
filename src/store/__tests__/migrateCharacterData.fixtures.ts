/**
 * Extra saves for the direct `migrateCharacterData` characterization
 * (migrateCharacterData.characterization.test.ts), on top of the shared
 * OBJECT_FIXTURES. All SYNTHETIC: each exists to reach a branch or an edge
 * of a branch the shared fixtures do not pin on their own.
 */
import { makeCharacter } from '@/utils/__tests__/test-utils';

type Json = Record<string, unknown>;

const FIREBALL_DESC =
  'A bright streak flashes from your pointing finger to a point you choose within range and then blossoms with a low roar into an explosion of flame. Each creature in a 20-foot-radius sphere centered on that point must make a Dexterity saving throw.';

/** A today-shaped character as plain JSON, without the fields a build from
 * before the schema version wrote. */
function plain(overrides: Json = {}): Json {
  return JSON.parse(JSON.stringify(makeCharacter(overrides as never))) as Json;
}

/** `class: null` takes the string/absent-class branch with an empty class. */
function nullClass(): Json {
  return { ...plain({ id: 'null-class', name: 'Nobody' }), class: null };
}

/** A string-class warlock with a level: slots and pact magic at that level,
 * and its spells keep `aoe` undefined (that branch never back-fills). */
function ancientWarlockWithSpells(): Json {
  return {
    id: 'ancient-warlock-5',
    name: 'Morwen',
    class: 'Warlock',
    level: 5,
    spells: [
      {
        id: 's1',
        name: 'Fireball',
        level: 3,
        school: 'Evocation',
        castingTime: '1 action',
        range: '150 feet',
        components: { verbal: true, somatic: true, material: false },
        duration: 'Instantaneous',
        description: FIREBALL_DESC,
        isPrepared: true,
        isAlwaysPrepared: false,
      },
    ],
    jackOfAllTrades: false,
  };
}

/** An object-class save with odd values the object-class branch has to
 * decide on: array class, non-boolean stackable flag above a count of 2, a
 * legacy bardicInspiration without a numeric count, non-number temp AC with
 * no active flag, a spell with no description or range, and a manual HP
 * mode that must be kept. */
function objectClassOddValues(): Json {
  const character = plain({
    id: 'odd-values',
    name: 'Odd',
    heroicInspiration: { count: 2, maxCount: 3 },
    hitPoints: {
      current: 10,
      max: 12,
      temporary: 0,
      calculationMode: 'manual',
    },
  } as Json);
  character.class = [];
  character.stackableInspiration = 'yes';
  character.bardicInspiration = { usesExpended: 'two' };
  character.classResources = { 'bardic-inspiration': { usesExpended: 0 } };
  character.tempArmorClass = '2';
  delete character.isTempACActive;
  character.spells = [{ id: 's-empty', name: 'Mystery', level: 1 }];
  delete character.sheetFavorites;
  return character;
}

/** An object-class save that lost its whole tail of later fields (a partial
 * import or a hand-edited file): every "ensure" default at once, with a
 * revision and stamps that must be kept. */
function objectClassBareMinimum(): Json {
  return {
    id: 'bare-min',
    name: 'Bare',
    revision: 5,
    lastMutatedAt: 1_700_000_000_000,
    lastMutatedBy: 'tab-x',
    class: { name: 'Rogue', isCustom: false, spellcaster: 'none' },
    level: 3,
    hitPoints: { current: 20, max: 20, temporary: 0 },
  };
}

export const EXTRA_MIGRATE_FIXTURES: Record<string, () => unknown> = {
  nullClass,
  ancientWarlockWithSpells,
  objectClassOddValues,
  objectClassBareMinimum,
};
