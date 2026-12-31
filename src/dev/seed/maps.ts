import {
  SEED_BATTLE_MAP_ID,
  SEED_CAMPAIGN_CODE,
  SEED_ENCOUNTER_IDS,
  SEED_LOCATION_ID,
  seedTime,
} from './constants';
import {
  backgroundImage,
  canvasState,
  combatantToken,
  markerPin,
  squareGrid,
  standaloneToken,
  stickyNote,
} from './canvas';
import type { BattleMap, MarkerDetail } from '@/types/battlemap';
import type { Encounter, EncounterEntity } from '@/types/encounter';
import type { LocationMap } from '@/types/location';

/** A map image already shipped in `public/` (1600x1003), so no upload. */
const MAP_IMAGE = { src: '/landing/battle-map.webp', w: 1600, h: 1003 };
const CELL = 50;

/** Same ring colours as `dispositionColor` in dm-vtt/combatantToken.ts. */
function tokenColor(entity: EncounterEntity): string {
  if (entity.color) return entity.color;
  if (entity.type === 'player') return '#12855C';
  if (entity.playerDisposition === 'ally') return '#2F6FD0';
  return '#C0392B';
}

/** Token cells for each entity of the active encounter, in entity order. */
const TOKEN_CELLS: Record<string, { col: number; row: number }> = {
  'ent-seed-brakka': { col: 14, row: 9 },
  'ent-seed-mage': { col: 22, row: 5 },
  'ent-seed-sereth': { col: 11, row: 11 },
  'ent-seed-ilsabet': { col: 10, row: 13 },
  'ent-seed-drow': { col: 20, row: 7 },
  'ent-seed-wren': { col: 12, row: 13 },
  'ent-seed-ogre': { col: 16, row: 8 },
  'ent-seed-dorran': { col: 13, row: 10 },
  'ent-seed-spirit': { col: 19, row: 11 },
  'ent-seed-pip': { col: 15, row: 12 },
  'ent-seed-lurker': { col: 17, row: 13 },
};

export const BATTLE_MAP_MARKERS: MarkerDetail[] = [
  {
    id: 'mk-seed-snare',
    title: 'Reed snare',
    body: 'A loop of wire hidden under the reeds.',
    dmNotes: 'Placed by the drow scouts the night before.',
    status: 'armed',
    discovery: { dc: 14, skill: 'perception' },
    trap: {
      disarmDc: 13,
      disarmMethod: 'thieves-tools',
      trigger: 'Stepping into the reeds east of the bridge',
      effect: 'Restrained until freed (DC 13 Strength)',
      damage: '1d6 piercing',
    },
  },
  {
    id: 'mk-seed-chest',
    title: 'Toll strongbox',
    body: 'Iron box bolted under the toll booth.',
    dmNotes: 'The ferryman kept the spare key here.',
    status: 'closed',
    lootAccess: 'open',
    loot: [
      {
        id: 'mk-seed-chest-potion',
        itemKind: 'inventory',
        quantity: 2,
        claimedQuantity: 0,
        item: {
          id: 'mk-seed-chest-potion-item',
          name: 'Potion of Healing',
          category: 'consumable',
          type: 'potion',
          rarity: 'common',
          quantity: 1,
          value: 5000,
          tags: [],
          createdAt: seedTime(0),
          updatedAt: seedTime(0),
        },
      },
    ],
  },
  {
    id: 'mk-seed-gate',
    title: 'Toll gate',
    body: 'The gate is down. The winch is on the far side.',
    dmNotes: '',
  },
];

function battleMapElements(active: Encounter) {
  const tokens = active.entities.map(entity => {
    const cell = TOKEN_CELLS[entity.id];
    if (!cell) throw new Error(`No seed token cell for ${entity.id}`);
    return combatantToken(
      {
        elementId: `tok-${entity.id}`,
        cell,
        cells: entity.tokenSize ?? 1,
        color: tokenColor(entity),
      },
      entity.id,
      CELL,
      entity.type === 'player' ? entity.playerCharacterId : undefined
    );
  });
  return [
    backgroundImage('bm-seed-bg', MAP_IMAGE.src, MAP_IMAGE),
    squareGrid('bm-seed-grid', CELL),
    stickyNote(
      'bm-seed-note',
      1250,
      60,
      '<p>Bridge planks east of the toll booth are rotten: difficult terrain.</p>'
    ),
    markerPin({
      elementId: 'el-seed-snare',
      ref: 'mk-seed-snare',
      kind: 'trap',
      label: 'Snare',
      color: 'red',
      x: 900,
      y: 560,
    }),
    markerPin({
      elementId: 'el-seed-chest',
      ref: 'mk-seed-chest',
      kind: 'loot',
      label: 'Strongbox',
      color: 'amber',
      x: 600,
      y: 400,
    }),
    markerPin({
      elementId: 'el-seed-gate',
      ref: 'mk-seed-gate',
      kind: 'door',
      label: 'Toll gate',
      color: 'blue',
      x: 1050,
      y: 450,
    }),
    ...tokens,
    ...standaloneToken(
      {
        elementId: 'tok-seed-cart',
        cell: { col: 6, row: 9 },
        cells: 2,
        color: '#334155',
      },
      'Supply cart',
      'SC',
      CELL
    ),
  ];
}

export function buildSeedBattleMap(encounters: Encounter[]): BattleMap {
  const active = encounters.find(e => e.id === SEED_ENCOUNTER_IDS.active);
  if (!active) throw new Error('Seed active encounter missing');
  return {
    id: SEED_BATTLE_MAP_ID,
    campaignCode: SEED_CAMPAIGN_CODE,
    name: 'Saltreed Bridge',
    mapImageUrl: MAP_IMAGE.src,
    mapImageSize: { w: MAP_IMAGE.w, h: MAP_IMAGE.h },
    canvasState: canvasState(
      battleMapElements(active),
      active.entities.flatMap(entity =>
        entity.type === 'player' && entity.playerCharacterId
          ? [{ characterId: entity.playerCharacterId, name: entity.name }]
          : []
      )
    ),
    // The trap pin is DM-only; players never see it.
    dmOnlyElements: { 'el-seed-snare': true },
    gridEnabled: true,
    gridSettings: {
      gridType: 'square',
      cellSize: CELL,
      strokeColor: '#94a3b8',
      strokeWidth: 1,
      opacity: 0.4,
    },
    linkedEncounterIds: [SEED_ENCOUNTER_IDS.active],
    markers: BATTLE_MAP_MARKERS,
    cameraViews: [
      {
        id: 'view-seed-bridge',
        name: 'Bridge',
        view: { x: 450, y: 250, w: 800, h: 500 },
      },
    ],
    createdAt: seedTime(0),
    updatedAt: seedTime(12),
  };
}

export function buildSeedLocation(): LocationMap {
  return {
    id: SEED_LOCATION_ID,
    campaignCode: SEED_CAMPAIGN_CODE,
    name: 'Saltreed Marches',
    mapImageUrl: MAP_IMAGE.src,
    mapImageSize: { w: MAP_IMAGE.w, h: MAP_IMAGE.h },
    canvasState: canvasState([
      backgroundImage('loc-seed-bg', MAP_IMAGE.src, MAP_IMAGE),
      markerPin({
        elementId: 'el-seed-store',
        ref: 'mk-seed-store',
        kind: 'npc',
        label: 'Ferry store',
        color: 'emerald',
        x: 420,
        y: 520,
      }),
      markerPin({
        elementId: 'el-seed-tower',
        ref: 'mk-seed-tower',
        kind: 'note',
        label: 'Drowned tower',
        color: 'purple',
        x: 1200,
        y: 260,
      }),
      markerPin({
        elementId: 'el-seed-bridge',
        ref: 'mk-seed-bridge',
        kind: 'door',
        label: 'Saltreed Bridge',
        color: 'orange',
        x: 800,
        y: 480,
      }),
    ]),
    dmOnlyElements: {},
    gridEnabled: false,
    markers: [
      {
        id: 'mk-seed-store',
        title: "Mabel's ferry store",
        body: 'Rope, lamp oil and dry socks.',
        dmNotes: 'Mabel fences goods for the drow.',
      },
      {
        id: 'mk-seed-tower',
        title: 'The drowned tower',
        body: 'Only the top two floors are above water.',
        dmNotes: "Ilsabet's catalogue is on the third floor, underwater.",
        status: 'hidden',
      },
      {
        id: 'mk-seed-bridge',
        title: 'Saltreed Bridge',
        body: 'Toll bridge over the marsh channel.',
        dmNotes: '',
        portal: { v: 1, kind: 'battlemap', id: SEED_BATTLE_MAP_ID },
      },
    ],
    createdAt: seedTime(0),
    updatedAt: seedTime(5),
  };
}
