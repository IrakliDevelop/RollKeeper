// Generic class resource actions of the character store, plus the cantrip
// scaling backfill that shared their section.
import { getActiveClassResources } from '@/utils/classResources';
import type { CharacterSlice } from '@/store/character/types';

export const createClassResourcesSlice: CharacterSlice<
  | 'useClassResource'
  | 'restoreClassResource'
  | 'resetClassResource'
  | 'backfillCantripScaling'
> = (set, get, mutate) => ({
  // Generic class resource management
  useClassResource: (id, amount = 1) => {
    mutate(character => {
      const active = getActiveClassResources(character).find(
        r => r.definition.id === id
      );
      if (!active) return character;
      const current = character.classResources?.[id]?.usesExpended ?? 0;
      const next = Math.min(active.maxUses, current + amount);
      if (next === current) return character;
      return {
        ...character,
        classResources: {
          ...character.classResources,
          [id]: {
            ...character.classResources?.[id],
            usesExpended: next,
          },
        },
      };
    });
  },

  restoreClassResource: (id, amount = 1) => {
    mutate(character => {
      const current = character.classResources?.[id]?.usesExpended ?? 0;
      const next = Math.max(0, current - amount);
      if (next === current) return character;
      return {
        ...character,
        classResources: {
          ...character.classResources,
          [id]: {
            ...character.classResources?.[id],
            usesExpended: next,
          },
        },
      };
    });
  },

  resetClassResource: id => {
    mutate(character => ({
      ...character,
      classResources: {
        ...character.classResources,
        [id]: {
          ...character.classResources?.[id],
          usesExpended: 0,
        },
      },
    }));
  },

  backfillCantripScaling: entries => {
    mutate(character => {
      const tableById = new Map(entries.map(e => [e.spellId, e.scaling]));
      let changed = false;
      const spells = character.spells.map(spell => {
        const scaling = tableById.get(spell.id);
        if (
          !scaling ||
          spell.level !== 0 ||
          spell.damageScaling !== undefined
        ) {
          return spell;
        }
        changed = true;
        return { ...spell, damageScaling: scaling };
      });
      if (!changed) return character;
      return { ...character, spells };
    });
  },
});
