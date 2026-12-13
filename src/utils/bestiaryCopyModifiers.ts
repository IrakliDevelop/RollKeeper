import { SKILL_ABILITY_MAP } from './constants';
import { abilityModifier, proficiencyBonusForCr } from './encounterConverter';
import { applySpellModification } from './bestiaryCopySpells';
import type {
  CopyableMonster,
  CopyModification,
  JsonFields,
} from './bestiaryCopy.types';

const ENTRY_PROPERTIES = [
  'action',
  'bonus',
  'reaction',
  'trait',
  'legendary',
  'mythic',
  'variant',
  'spellcasting',
  'actionHeader',
  'bonusHeader',
  'reactionHeader',
  'legendaryHeader',
  'mythicHeader',
];

const SIZE_ORDER = ['T', 'S', 'M', 'L', 'H', 'G'];
const SKILL_ABILITIES = new Map(
  Object.entries(SKILL_ABILITY_MAP).map(([skill, ability]) => [
    skill.toLowerCase(),
    ability.slice(0, 3),
  ])
);

export function applyCopyModification(
  monster: CopyableMonster,
  property: string,
  modification: CopyModification
): void {
  if (modification === 'remove') {
    delete monster[property];
    return;
  }
  const mod = mapStrings(modification, value =>
    substituteVariables(value, monster)
  );
  if (isStatModification(mod)) {
    if (property !== '_')
      throw new Error(`Invalid property for ${mod.mode}: ${property}`);
    applyStatModification(monster, mod);
    return;
  }
  if (property === '_') throw new Error(`Invalid stat modifier: ${mod.mode}`);
  for (const field of property === '*' ? ENTRY_PROPERTIES : [property]) {
    applyPropertyModification(monster, field, mod);
  }
}

type Modification = Exclude<CopyModification, 'remove'>;

const STAT_MODES = {
  setProp: true,
  addSkills: true,
  addSenses: true,
  maxSize: true,
  scalarMultXp: true,
  addSpells: true,
  replaceSpells: true,
  removeSpells: true,
};
type StatModification = Extract<
  Modification,
  { mode: keyof typeof STAT_MODES }
>;

function isStatModification(mod: Modification): mod is StatModification {
  return Object.hasOwn(STAT_MODES, mod.mode);
}

function applyPropertyModification(
  monster: JsonFields,
  property: string,
  mod: Exclude<Modification, StatModification>
) {
  switch (mod.mode) {
    case 'replaceTxt':
      return replaceEntryText(monster, property, mod);
    case 'scalarAddHit':
    case 'scalarAddDc':
      monster[property] = adjustRollTags(monster[property], mod);
      return;
    case 'scalarAddProp':
    case 'scalarMultProp':
    case 'prefixSuffixStringProp':
      updateProperty(monster[property], mod);
      return;
    case 'appendArr':
    case 'prependArr':
    case 'appendIfNotExistsArr':
    case 'replaceArr':
    case 'removeArr':
    case 'insertArr':
      monster[property] = editArray(asArray(monster[property]), mod);
      return;
  }
  throw new Error(`Unsupported bestiary copy modifier for ${property}`);
}

function applyStatModification(
  monster: CopyableMonster,
  mod: StatModification
) {
  switch (mod.mode) {
    case 'setProp':
      monster[mod.prop] = mod.value;
      return;
    case 'addSkills':
      addSkills(monster, mod.skills);
      return;
    case 'addSenses':
      addSenses(monster, mod.senses);
      return;
    case 'maxSize':
      capSize(monster, mod.max);
      return;
    case 'scalarMultXp':
      // Challenge rating is imported. The bestiary does not expose XP.
      return;
    case 'addSpells':
    case 'replaceSpells':
    case 'removeSpells':
      applySpellModification(monster, mod);
      return;
  }
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isFields(value: unknown): value is JsonFields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function forceArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

function editArray(
  entries: unknown[],
  mod: Extract<Modification, { items: unknown } | { mode: 'removeArr' }>
): unknown[] {
  switch (mod.mode) {
    case 'appendArr':
      return [...entries, ...forceArray(mod.items)];
    case 'prependArr':
      return [...forceArray(mod.items), ...entries];
    case 'appendIfNotExistsArr': {
      const existing = new Set(entries.map(item => JSON.stringify(item)));
      return [
        ...entries,
        ...forceArray(mod.items).filter(
          item => !existing.has(JSON.stringify(item))
        ),
      ];
    }
    case 'replaceArr': {
      const index = entries.findIndex(item => entryName(item) === mod.replace);
      if (index >= 0) entries.splice(index, 1, ...forceArray(mod.items));
      return entries;
    }
    case 'removeArr':
      return mod.names !== undefined
        ? removeItems(entries, forceArray(mod.names), entryName)
        : removeItems(entries, forceArray(mod.items), item => item);
    case 'insertArr':
      entries.splice(
        mod.index === -1 ? entries.length : mod.index,
        0,
        ...forceArray(mod.items)
      );
      return entries;
  }
}

function entryName(item: unknown): unknown {
  return isFields(item) ? item.name : item;
}

function removeItems(
  entries: unknown[],
  targets: unknown[],
  identify: (item: unknown) => unknown
) {
  for (const target of targets) {
    const index = entries.findIndex(entry => identify(entry) === target);
    if (index >= 0) entries.splice(index, 1);
  }
  return entries;
}

function mapStrings<T>(value: T, convert: (text: string) => string): T;
function mapStrings(
  value: unknown,
  convert: (text: string) => string
): unknown {
  if (typeof value === 'string') return convert(value);
  if (Array.isArray(value)) return value.map(item => mapStrings(item, convert));
  if (isFields(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        mapStrings(item, convert),
      ])
    );
  }
  return value;
}

function replaceEntryText(
  monster: JsonFields,
  property: string,
  mod: Extract<Modification, { mode: 'replaceTxt' }>
) {
  const entries = monster[property];
  if (!Array.isArray(entries)) return;
  const expression = new RegExp(mod.replace, `g${mod.flags ?? ''}`);
  const replace = (text: string) =>
    mod.tagInsensitive
      ? text.replace(expression, mod.with)
      : text
          .split(/(\{@[^}]*\})/)
          .map(part =>
            part.startsWith('{@') ? part : part.replace(expression, mod.with)
          )
          .join('');
  const properties = mod.props ?? [
    null,
    'entries',
    'headerEntries',
    'footerEntries',
  ];
  monster[property] = entries.map(entry => {
    if (typeof entry === 'string' && properties.includes(null))
      return replace(entry);
    if (!isFields(entry)) return entry;
    for (const key of properties) {
      if (key !== null && Object.hasOwn(entry, key))
        entry[key] = mapStrings(entry[key], replace);
    }
    return entry;
  });
}

function adjustRollTags(
  value: unknown,
  mod: Extract<Modification, { mode: 'scalarAddHit' | 'scalarAddDc' }>
) {
  const tag = mod.mode === 'scalarAddHit' ? 'hit' : 'dc';
  const pattern = new RegExp(`\\{@${tag} ([-+]?\\d+)(?:\\|[^}]+)?}`, 'g');
  return mapStrings(value, text =>
    text.replace(
      pattern,
      (_, amount) => `{@${tag} ${Number(amount) + mod.scalar}}`
    )
  );
}

function updateProperty(
  target: unknown,
  mod: Extract<
    Modification,
    { mode: 'scalarMultProp' | 'scalarAddProp' | 'prefixSuffixStringProp' }
  >
) {
  if (!isFields(target)) return;
  for (const key of mod.prop === '*' ? Object.keys(target) : [mod.prop]) {
    const value = target[key];
    if (mod.mode === 'prefixSuffixStringProp') {
      if (typeof value === 'string')
        target[key] = `${mod.prefix ?? ''}${value}${mod.suffix ?? ''}`;
      continue;
    }
    if (typeof value !== 'number' && typeof value !== 'string') continue;
    const number = Number(value);
    if (!Number.isFinite(number)) continue;
    const adjusted =
      mod.mode === 'scalarAddProp' ? number + mod.scalar : number * mod.scalar;
    const result = mod.floor ? Math.floor(adjusted) : adjusted;
    target[key] = typeof value === 'string' ? signed(result) : result;
  }
}

function signed(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

function proficiency(monster: CopyableMonster): number {
  const cr = isFields(monster.cr) ? monster.cr.cr : monster.cr;
  return proficiencyBonusForCr(String(cr ?? '0'));
}

function addSkills(monster: CopyableMonster, skills: Record<string, number>) {
  monster.skill ??= {};
  for (const [skill, multiplier] of Object.entries(skills)) {
    const ability = SKILL_ABILITIES.get(
      skill.replaceAll(' ', '').toLowerCase()
    );
    if (!ability) throw new Error(`Unknown bestiary skill: ${skill}`);
    const bonus =
      abilityModifier(Number(monster[ability])) +
      multiplier * proficiency(monster);
    if (!(skill in monster.skill) || Number(monster.skill[skill]) < bonus) {
      monster.skill[skill] = signed(bonus);
    }
  }
}

function addSenses(
  monster: CopyableMonster,
  senses: Extract<Modification, { mode: 'addSenses' }>['senses']
) {
  monster.senses ??= [];
  for (const { type, range } of forceArray(senses)) {
    const pattern = new RegExp(`^${type} (\\d+)`, 'i');
    const index = monster.senses.findIndex(value =>
      pattern.test(String(value))
    );
    const text = `${type} ${range} ft.`;
    if (index === -1) {
      monster.senses.push(text);
    } else if (
      Number(pattern.exec(String(monster.senses[index]))?.[1]) < range
    ) {
      monster.senses[index] = text;
    }
  }
}

function capSize(monster: CopyableMonster, max: string) {
  const sizes = forceArray(monster.size ?? max);
  const capped = SIZE_ORDER.slice(0, SIZE_ORDER.indexOf(max) + 1).filter(size =>
    sizes.includes(size)
  );
  monster.size = capped.length ? capped : [max];
}

function templateName(monster: CopyableMonster, titleCase: boolean): string {
  const { name, isNamedCreature, shortName } = monster;
  const prefix = isNamedCreature ? '' : titleCase ? 'The ' : 'the ';
  if (shortName === true) return prefix + name;
  if (typeof shortName === 'string') {
    if (!isNamedCreature) return prefix + shortName.toLowerCase();
    return titleCase
      ? shortName.replace(/\b\w/g, letter => letter.toUpperCase())
      : shortName;
  }
  const base = name
    .split(',')[0]
    .replace(/(?:adult|ancient|young) \w+ (dragon|dracolich)/gi, '$1');
  return prefix + (isNamedCreature ? base.split(' ')[0] : base.toLowerCase());
}

function substituteVariables(text: string, monster: CopyableMonster): string {
  return text.replace(/<\$([^$]+)\$>/g, (_, variable: string) => {
    const [operation, detail] = variable.split('__');
    switch (operation) {
      case 'title_short_name':
        return templateName(monster, true);
      case 'short_name':
        return templateName(monster, false);
      case 'spell_dc':
        return String(
          8 + proficiency(monster) + abilityModifier(Number(monster[detail]))
        );
      case 'to_hit':
        return signed(
          proficiency(monster) + abilityModifier(Number(monster[detail]))
        );
      case 'damage_mod':
        return damageModifier(abilityModifier(Number(monster[detail])));
      case 'damage_avg': {
        const [diceAverage, ability] = detail.split('+');
        return String(
          Math.floor(
            Number(diceAverage) + abilityModifier(Number(monster[ability]))
          )
        );
      }
      default:
        throw new Error(`Unsupported bestiary template variable: ${variable}`);
    }
  });
}

function damageModifier(value: number): string {
  if (value === 0) return '';
  return value > 0 ? ` + ${value}` : ` - ${Math.abs(value)}`;
}
