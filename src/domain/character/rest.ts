// Short and long rest rules: what a rest restores on a character.
import type { CharacterState, SpellSlots } from '@/types/character';
import { getActiveClassResources } from '@/utils/classResources';
import { toggleBuff } from '@/domain/character/buffs';
import type { RuleEnv } from '@/domain/character/env';

type RestType = 'short' | 'long' | 'dawn';

interface Charge {
  restType: RestType;
  usedCharges: number;
}

interface ChargedItem<C extends Charge> {
  charges?: C[];
  updatedAt: string;
}

// Short rest: only `short` charges come back. An item with no short-rest
// charge keeps its reference.
function resetShortRestCharges<C extends Charge, T extends ChargedItem<C>>(
  item: T,
  now: string
): T {
  if (!item.charges || item.charges.length === 0) return item;
  if (!item.charges.some(c => c.restType === 'short')) return item;
  return {
    ...item,
    charges: item.charges.map(charge =>
      charge.restType === 'short' ? { ...charge, usedCharges: 0 } : charge
    ),
    updatedAt: now,
  };
}

// Long rest: every charge comes back, whatever its rest type.
function resetAllCharges<C extends Charge, T extends ChargedItem<C>>(
  item: T,
  now: string
): T {
  if (!item.charges || item.charges.length === 0) return item;
  return {
    ...item,
    charges: item.charges.map(charge => ({ ...charge, usedCharges: 0 })),
    updatedAt: now,
  };
}

function resetShortRestTraits(character: CharacterState) {
  return character.trackableTraits.map(trait =>
    trait.restType === 'short' ? { ...trait, usedUses: 0 } : trait
  );
}

function resetShortRestFeatures(character: CharacterState) {
  return character.extendedFeatures.map(feature =>
    feature.restType === 'short' && !feature.isPassive
      ? { ...feature, usedUses: 0 }
      : feature
  );
}

function resetAllTraits(character: CharacterState) {
  return character.trackableTraits.map(trait => ({ ...trait, usedUses: 0 }));
}

function resetAllFeatures(character: CharacterState) {
  return character.extendedFeatures.map(feature =>
    feature.isPassive ? feature : { ...feature, usedUses: 0 }
  );
}

// Pact Magic slots come back on both rests.
function resetPactMagic(character: CharacterState) {
  const pactMagic = character.pactMagic;
  if (!pactMagic) return pactMagic;
  return { ...pactMagic, slots: { ...pactMagic.slots, used: 0 } };
}

function freshReaction() {
  return { hasUsedReaction: false };
}

// Each class resource follows its own short-rest rule: none, one use, or all.
function resetShortRestClassResources(character: CharacterState) {
  const resources = { ...(character.classResources ?? {}) };
  for (const active of getActiveClassResources(character)) {
    const rule = active.definition.getShortRestReset(active.classLevel);
    if (rule === 0) continue;
    const id = active.definition.id;
    const current = resources[id]?.usesExpended ?? 0;
    resources[id] = {
      ...resources[id],
      usesExpended: rule === 'all' ? 0 : Math.max(0, current - 1),
    };
  }
  return resources;
}

function resetAllClassResources(character: CharacterState) {
  return Object.fromEntries(
    Object.entries(character.classResources ?? {}).map(([id, usage]) => [
      id,
      { ...usage, usesExpended: 0 },
    ])
  );
}

// Innate and at-will free casts reset on a long rest.
function resetFreeCasts(character: CharacterState) {
  return character.spells.map(spell =>
    spell.freeCastsUsed ? { ...spell, freeCastsUsed: 0 } : spell
  );
}

function resetSpellSlots(character: CharacterState): SpellSlots {
  const slots = { ...character.spellSlots };
  for (let level = 1; level <= 9; level++) {
    const slot = character.spellSlots[level as keyof SpellSlots];
    if (slot) slots[level as keyof SpellSlots] = { ...slot, used: 0 };
  }
  return slots;
}

function resetHitDice(character: CharacterState) {
  const pools = { ...character.hitDicePools };
  Object.keys(pools).forEach(dieType => {
    pools[dieType] = { ...pools[dieType], used: 0 };
  });
  return pools;
}

// Heal to full, drop temporary HP and clear death saves.
function restoreHitPoints(character: CharacterState) {
  return {
    ...character.hitPoints,
    current: character.hitPoints.max,
    temporary: 0,
    deathSaves: undefined,
  };
}

// Buffs end on a long rest but stay on the sheet to switch on again. Each
// active buff switches off through the toggle, which also removes its effects.
function endActiveBuffs(
  character: CharacterState,
  env: RuleEnv
): CharacterState {
  return (character.temporaryBuffs || [])
    .filter(buff => buff.isActive)
    .reduce(
      (current, buff) => toggleBuff(current, { id: buff.id }, env),
      character
    );
}

// Summons heal to full and lose temp HP and every condition the DM did not set.
function restoreSummons(character: CharacterState) {
  return character.summons?.map(summon => ({
    ...summon,
    entity: {
      ...summon.entity,
      currentHp: summon.entity.maxHp,
      tempHp: 0,
      conditions: summon.entity.conditions.filter(c => c.source === 'dm'),
    },
  }));
}

export function takeShortRest(
  character: CharacterState,
  _args: undefined,
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    trackableTraits: resetShortRestTraits(character),
    extendedFeatures: resetShortRestFeatures(character),
    weapons: character.weapons.map(w => resetShortRestCharges(w, env.now)),
    magicItems: character.magicItems.map(i =>
      resetShortRestCharges(i, env.now)
    ),
    pactMagic: resetPactMagic(character),
    reaction: freshReaction(),
    classResources: resetShortRestClassResources(character),
  };
}

export function takeLongRest(
  restingCharacter: CharacterState,
  _args: undefined,
  env: RuleEnv
): CharacterState {
  // Buffs end first, so the rest's hit point rule has the last word.
  const character = endActiveBuffs(restingCharacter, env);
  return {
    ...character,
    trackableTraits: resetAllTraits(character),
    extendedFeatures: resetAllFeatures(character),
    weapons: character.weapons.map(w => resetAllCharges(w, env.now)),
    magicItems: character.magicItems.map(i => resetAllCharges(i, env.now)),
    spells: resetFreeCasts(character),
    spellSlots: resetSpellSlots(character),
    pactMagic: resetPactMagic(character),
    hitDicePools: resetHitDice(character),
    hitPoints: restoreHitPoints(character),
    reaction: freshReaction(),
    // Temp AC switches off but keeps its saved value.
    isTempACActive: false,
    classResources: resetAllClassResources(character),
    temporaryBuffs: [...(character.temporaryBuffs || [])],
    summons: restoreSummons(character),
    daysSpent: (character.daysSpent || 0) + 1,
  };
}
