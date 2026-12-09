// Short and long rest actions of the character store.
import type { SpellSlots } from '@/types/character';
import { getActiveClassResources } from '@/utils/classResources';
import type { CharacterSlice } from '@/store/character/types';

const createShortRestSlice: CharacterSlice<'takeShortRest'> = (
  set,
  get,
  mutate
) => ({
  // Rest management (centralized)
  takeShortRest: () => {
    mutate(character => {
      // Reset short rest abilities (trackableTraits and extendedFeatures)
      const resetTrackableTraits = character.trackableTraits.map(trait =>
        trait.restType === 'short' ? { ...trait, usedUses: 0 } : trait
      );

      const resetExtendedFeatures = character.extendedFeatures.map(feature =>
        feature.restType === 'short' && !feature.isPassive
          ? { ...feature, usedUses: 0 }
          : feature
      );

      // Reset short rest weapon charges
      const resetWeapons = character.weapons.map(weapon => {
        if (!weapon.charges || weapon.charges.length === 0) return weapon;

        const resetCharges = weapon.charges.map(charge =>
          charge.restType === 'short' ? { ...charge, usedCharges: 0 } : charge
        );

        // Only update weapon if any charges were reset
        const hasResetCharges = weapon.charges.some(
          c => c.restType === 'short'
        );
        if (!hasResetCharges) return weapon;

        return {
          ...weapon,
          charges: resetCharges,
          updatedAt: new Date().toISOString(),
        };
      });

      // Reset short rest magic item charges
      const resetMagicItems = character.magicItems.map(item => {
        if (!item.charges || item.charges.length === 0) return item;

        const resetCharges = item.charges.map(charge =>
          charge.restType === 'short' ? { ...charge, usedCharges: 0 } : charge
        );

        // Only update item if any charges were reset
        const hasResetCharges = item.charges.some(c => c.restType === 'short');
        if (!hasResetCharges) return item;

        return {
          ...item,
          charges: resetCharges,
          updatedAt: new Date().toISOString(),
        };
      });

      // Reset Pact Magic slots (if Warlock)
      let resetPactMagic = character.pactMagic;
      if (resetPactMagic) {
        resetPactMagic = {
          ...resetPactMagic,
          slots: {
            ...resetPactMagic.slots,
            used: 0,
          },
        };
      }

      // Reset reaction
      const resetReaction = {
        hasUsedReaction: false,
      };

      // Reset class resources per each resource's short-rest rule
      const resetClassResources = {
        ...(character.classResources ?? {}),
      };
      for (const active of getActiveClassResources(character)) {
        const rule = active.definition.getShortRestReset(active.classLevel);
        if (rule === 0) continue;
        const current =
          resetClassResources[active.definition.id]?.usesExpended ?? 0;
        resetClassResources[active.definition.id] = {
          ...resetClassResources[active.definition.id],
          usesExpended: rule === 'all' ? 0 : Math.max(0, current - 1),
        };
      }

      return {
        ...character,
        trackableTraits: resetTrackableTraits,
        extendedFeatures: resetExtendedFeatures,
        weapons: resetWeapons,
        magicItems: resetMagicItems,
        pactMagic: resetPactMagic,
        reaction: resetReaction,
        classResources: resetClassResources,
      };
    });
  },
});

type LongRestSlice = CharacterSlice<'takeLongRest'>;

const createLongRestSlice: LongRestSlice = (set, get, mutate) => ({
  takeLongRest: () => {
    mutate(character => {
      // Reset ALL abilities (both short and long rest)
      const resetTrackableTraits = character.trackableTraits.map(trait => ({
        ...trait,
        usedUses: 0,
      }));

      const resetExtendedFeatures = character.extendedFeatures.map(feature =>
        feature.isPassive ? feature : { ...feature, usedUses: 0 }
      );

      // Reset ALL weapon charges (both short and long rest)
      const resetWeapons = character.weapons.map(weapon => {
        if (!weapon.charges || weapon.charges.length === 0) return weapon;

        return {
          ...weapon,
          charges: weapon.charges.map(charge => ({
            ...charge,
            usedCharges: 0,
          })),
          updatedAt: new Date().toISOString(),
        };
      });

      // Reset ALL magic item charges (short, long, and dawn rest types)
      const resetMagicItems = character.magicItems.map(item => {
        if (!item.charges || item.charges.length === 0) return item;

        return {
          ...item,
          charges: item.charges.map(charge => ({
            ...charge,
            usedCharges: 0,
          })),
          updatedAt: new Date().toISOString(),
        };
      });

      // Reset free casts on all spells (innate / at-will tracking)
      const resetSpells = character.spells.map(spell =>
        spell.freeCastsUsed ? { ...spell, freeCastsUsed: 0 } : spell
      );

      // Reset ALL spell slots
      const resetSpellSlots = { ...character.spellSlots };
      for (let level = 1; level <= 9; level++) {
        const slot = character.spellSlots[level as keyof SpellSlots];
        if (slot) {
          resetSpellSlots[level as keyof SpellSlots] = {
            ...slot,
            used: 0,
          };
        }
      }

      // Reset Pact Magic slots (if Warlock)
      let resetPactMagic = character.pactMagic;
      if (resetPactMagic) {
        resetPactMagic = {
          ...resetPactMagic,
          slots: {
            ...resetPactMagic.slots,
            used: 0,
          },
        };
      }

      // Reset ALL hit dice
      const resetHitDicePools = { ...character.hitDicePools };
      Object.keys(resetHitDicePools).forEach(dieType => {
        resetHitDicePools[dieType] = {
          ...resetHitDicePools[dieType],
          used: 0,
        };
      });

      // Reset HP to max (remove temp HP, heal to full)
      const resetHitPoints = {
        ...character.hitPoints,
        current: character.hitPoints.max,
        temporary: 0,
        deathSaves: undefined, // Clear death saves
      };

      // Reset reaction
      const resetReaction = {
        hasUsedReaction: false,
      };

      // Reset temp AC (deactivate but preserve saved value)
      const resetIsTempACActive = false;

      // Reset all class resources (long rest restores everything)
      const resetClassResources = Object.fromEntries(
        Object.entries(character.classResources ?? {}).map(([id, usage]) => [
          id,
          { ...usage, usesExpended: 0 },
        ])
      );

      // Deactivate all temporary buffs (preserve them for re-enabling)
      const deactivatedBuffs = (character.temporaryBuffs || []).map(buff =>
        buff.isActive
          ? {
              ...buff,
              isActive: false,
              updatedAt: new Date().toISOString(),
            }
          : buff
      );

      // Reset summons HP to max, clear temp HP and conditions
      const resetSummons = character.summons?.map(summon => ({
        ...summon,
        entity: {
          ...summon.entity,
          currentHp: summon.entity.maxHp,
          tempHp: 0,
          conditions: summon.entity.conditions.filter(c => c.source === 'dm'),
        },
      }));

      return {
        ...character,
        trackableTraits: resetTrackableTraits,
        extendedFeatures: resetExtendedFeatures,
        weapons: resetWeapons,
        magicItems: resetMagicItems,
        spells: resetSpells,
        spellSlots: resetSpellSlots,
        pactMagic: resetPactMagic,
        hitDicePools: resetHitDicePools,
        hitPoints: resetHitPoints,
        reaction: resetReaction,
        isTempACActive: resetIsTempACActive,
        classResources: resetClassResources,
        temporaryBuffs: deactivatedBuffs,
        summons: resetSummons,
        daysSpent: (character.daysSpent || 0) + 1,
      };
    });
  },
});

type RestSlice = CharacterSlice<'takeShortRest' | 'takeLongRest'>;

export const createRestSlice: RestSlice = (set, get, mutate) => ({
  ...createShortRestSlice(set, get, mutate),
  ...createLongRestSlice(set, get, mutate),
});
