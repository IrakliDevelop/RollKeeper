import { DEFAULT_CHARACTER_STATE } from '@/utils/constants';
import { SEED_EPOCH_ISO } from './constants';
import type {
  ActiveCondition,
  ArmorItem,
  CharacterState,
  ExtendedFeature,
  InventoryItem,
  Language,
  MagicItem,
  RichTextContent,
  SkillName,
  ToolProficiency,
  Weapon,
} from '@/types/character';

/** Created/updated stamps every seeded record carries. */
export const STAMPS = { createdAt: SEED_EPOCH_ISO, updatedAt: SEED_EPOCH_ISO };

/**
 * The app's default character (the same object the "new character" flow
 * starts from), deep-copied, with a fixed id and the given overrides.
 */
export function baseCharacter(
  id: string,
  overrides: Partial<CharacterState>
): CharacterState {
  const base = structuredClone(DEFAULT_CHARACTER_STATE);
  return {
    ...base,
    id,
    revision: 1,
    lastMutatedAt: Date.parse(SEED_EPOCH_ISO),
    ...overrides,
  };
}

/** Default skills with the listed ones proficient (and expertise). */
export function skillsWith(
  proficient: SkillName[],
  expertise: SkillName[] = []
): CharacterState['skills'] {
  const skills = structuredClone(DEFAULT_CHARACTER_STATE.skills);
  for (const name of [...proficient, ...expertise]) {
    skills[name] = {
      proficient: true,
      expertise: expertise.includes(name),
    };
  }
  return skills;
}

type AbilityKey = keyof CharacterState['savingThrows'];

export function savesWith(
  proficient: AbilityKey[]
): CharacterState['savingThrows'] {
  const saves = structuredClone(DEFAULT_CHARACTER_STATE.savingThrows);
  for (const ability of proficient) saves[ability] = { proficient: true };
  return saves;
}

export function feature(
  id: string,
  name: string,
  details: Partial<ExtendedFeature> & Pick<ExtendedFeature, 'sourceType'>
): ExtendedFeature {
  return {
    id,
    name,
    description: '',
    maxUses: 0,
    usedUses: 0,
    restType: 'long',
    displayOrder: 0,
    isPassive: (details.maxUses ?? 0) === 0,
    ...details,
    ...STAMPS,
  };
}

/** A session note (`RichTextContent` in the "note" category). */
export function note(
  id: string,
  title: string,
  content: string,
  order = 0
): RichTextContent {
  return { id, title, content, category: 'note', order, ...STAMPS };
}

export function inventoryItem(
  id: string,
  name: string,
  details: Partial<InventoryItem> = {}
): InventoryItem {
  return {
    id,
    name,
    category: 'misc',
    quantity: 1,
    tags: [],
    ...details,
    ...STAMPS,
  };
}

export function magicItem(
  id: string,
  name: string,
  details: Partial<MagicItem> &
    Pick<MagicItem, 'category' | 'rarity' | 'description'>
): MagicItem {
  return {
    id,
    name,
    properties: [],
    requiresAttunement: false,
    isAttuned: false,
    isEquipped: true,
    ...details,
    ...STAMPS,
  };
}

export function weapon(
  id: string,
  name: string,
  details: Partial<Weapon> & Pick<Weapon, 'category' | 'weaponType' | 'damage'>
): Weapon {
  return {
    id,
    name,
    enhancementBonus: 0,
    properties: [],
    isEquipped: true,
    ...details,
    ...STAMPS,
  };
}

export function armor(
  id: string,
  name: string,
  details: Omit<ArmorItem, 'id' | 'name' | 'createdAt' | 'updatedAt'>
): ArmorItem {
  return { id, name, ...details, ...STAMPS };
}

export function condition(
  id: string,
  name: string,
  description: string,
  details: Partial<ActiveCondition> = {}
): ActiveCondition {
  return {
    id,
    name,
    source: 'XPHB',
    description,
    stackable: false,
    count: 1,
    appliedAt: SEED_EPOCH_ISO,
    ...details,
  };
}

export function languages(prefix: string, names: string[]): Language[] {
  return names.map((name, i) => ({
    id: `${prefix}-lang-${i}`,
    name,
    ...STAMPS,
  }));
}

export function tools(
  prefix: string,
  entries: Array<[string, ToolProficiency['proficiencyLevel']]>
): ToolProficiency[] {
  return entries.map(([name, proficiencyLevel], i) => ({
    id: `${prefix}-tool-${i}`,
    name,
    proficiencyLevel,
    ...STAMPS,
  }));
}

/** A copy of `slots` with `used` spent per level (never above max). */
export function spendSlots(
  slots: CharacterState['spellSlots'],
  used: Partial<Record<1 | 2 | 3 | 4 | 5, number>>
): CharacterState['spellSlots'] {
  const result = structuredClone(slots);
  for (const [level, count] of Object.entries(used)) {
    const slot = result[Number(level) as 1];
    slot.used = Math.min(slot.max, count ?? 0);
  }
  return result;
}
