// Temporary buff rules: the buff list, and what switching a buff on or off
// does to hit points and defenses.
import type {
  BuffEffect,
  BuffTargetStat,
  CharacterState,
  HitPoints,
  TemporaryBuff,
} from '@/types/character';
import type { RuleEnv } from '@/domain/character/env';

export type NewBuff = Omit<TemporaryBuff, 'id' | 'createdAt' | 'updatedAt'>;

export function addBuff(
  character: CharacterState,
  args: { buff: NewBuff },
  env: RuleEnv
): CharacterState {
  const newBuff: TemporaryBuff = {
    ...args.buff,
    id: env.newId(),
    createdAt: env.now,
    updatedAt: env.now,
  };
  return {
    ...character,
    temporaryBuffs: [...(character.temporaryBuffs || []), newBuff],
  };
}

export function updateBuff(
  character: CharacterState,
  args: { id: string; updates: Partial<TemporaryBuff> },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    temporaryBuffs: (character.temporaryBuffs || []).map(b =>
      b.id === args.id ? { ...b, ...args.updates, updatedAt: env.now } : b
    ),
  };
}

export function deleteBuff(
  character: CharacterState,
  args: { id: string }
): CharacterState {
  return {
    ...character,
    temporaryBuffs: (character.temporaryBuffs || []).filter(
      b => b.id !== args.id
    ),
  };
}

export function clearAllBuffs(character: CharacterState): CharacterState {
  return { ...character, temporaryBuffs: [] };
}

// The parts of a character a buff's effects can change when it toggles.
interface BuffTargets {
  hitPoints: HitPoints;
  damageResistances: string[];
  damageImmunities: string[];
  conditionImmunities: string[];
}

type ListTarget =
  | 'damageResistances'
  | 'damageImmunities'
  | 'conditionImmunities';

// Effects that add one entry to a defense list while the buff is on.
const LIST_EFFECTS: Partial<
  Record<
    BuffTargetStat,
    { list: ListTarget; entry: 'targetDamageType' | 'targetCondition' }
  >
> = {
  damageResistance: { list: 'damageResistances', entry: 'targetDamageType' },
  damageImmunity: { list: 'damageImmunities', entry: 'targetDamageType' },
  conditionImmunity: { list: 'conditionImmunities', entry: 'targetCondition' },
};

// On: take the higher of current and granted temp HP. Off: remove the grant.
function applyTempHp(
  hitPoints: HitPoints,
  value: number,
  active: boolean
): HitPoints {
  const temporary = active
    ? Math.max(hitPoints.temporary, value)
    : Math.max(0, hitPoints.temporary - value);
  return { ...hitPoints, temporary };
}

function applyListEntry(list: string[], entry: string, active: boolean) {
  if (!active) return list.filter(item => item !== entry);
  return list.includes(entry) ? list : [...list, entry];
}

function applyEffect(
  targets: BuffTargets,
  effect: BuffEffect,
  active: boolean
): BuffTargets {
  if (effect.targetStat === 'tempHp' && effect.mode === 'grant') {
    const hitPoints = applyTempHp(targets.hitPoints, effect.value, active);
    return { ...targets, hitPoints };
  }
  const listEffect = LIST_EFFECTS[effect.targetStat];
  const entry = listEffect && effect[listEffect.entry];
  if (!listEffect || !entry) return targets;
  const list = applyListEntry(targets[listEffect.list], entry, active);
  return { ...targets, [listEffect.list]: list };
}

// Always fresh copies, even when no effect applies: the toggle writes all four.
function currentTargets(character: CharacterState): BuffTargets {
  return {
    hitPoints: { ...character.hitPoints },
    damageResistances: [...(character.damageResistances || [])],
    damageImmunities: [...(character.damageImmunities || [])],
    conditionImmunities: [...(character.conditionImmunities || [])],
  };
}

// Switches a buff on or off and applies or removes its effects. An unknown id
// returns the character unchanged.
export function toggleBuff(
  character: CharacterState,
  args: { id: string },
  env: RuleEnv
): CharacterState {
  const buffs = character.temporaryBuffs || [];
  const buff = buffs.find(b => b.id === args.id);
  if (!buff) return character;

  const active = !buff.isActive;
  const targets = buff.effects.reduce(
    (current, effect) => applyEffect(current, effect, active),
    currentTargets(character)
  );
  return {
    ...character,
    temporaryBuffs: buffs.map(b =>
      b.id === args.id ? { ...b, isActive: active, updatedAt: env.now } : b
    ),
    ...targets,
  };
}
