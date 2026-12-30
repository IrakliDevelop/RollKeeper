// Spell slots on a combatant's spellcasting block. The rules live in
// @/domain/encounter/spellSlots; slots are entity-local (a library NPC's
// slots are copied in on add and not written back).
import {
  adjustSpellSlot,
  castSpell,
  restoreSpellUse,
  setSpellSlotMax,
} from '@/domain/encounter/spellSlots';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import type { EncounterEntity } from '@/types/encounter';
import type { EncounterSlice } from '@/store/encounter/types';

export const createSpellSlotsSlice: EncounterSlice<
  | 'adjustEntitySpellSlot'
  | 'setEntitySpellSlotMax'
  | 'castEntitySpell'
  | 'restoreEntitySpellUse'
> = (set, get) => {
  const update = (
    encounterId: string,
    entityId: string,
    fn: (entity: EncounterEntity) => EncounterEntity
  ) => {
    const entity = get()
      .encounters.find(e => e.id === encounterId)
      ?.entities.find(e => e.id === entityId);
    // A refused change leaves the encounters array untouched.
    if (!entity || fn(entity) === entity) return;
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        fn
      ),
    }));
  };

  return {
    adjustEntitySpellSlot: (encounterId, entityId, level, delta) =>
      update(encounterId, entityId, e => adjustSpellSlot(e, level, delta)),
    setEntitySpellSlotMax: (encounterId, entityId, level, max) =>
      update(encounterId, entityId, e => setSpellSlotMax(e, level, max)),
    castEntitySpell: (encounterId, entityId, cast) =>
      update(encounterId, entityId, e => castSpell(e, cast)),
    restoreEntitySpellUse: (encounterId, entityId, spellName) =>
      update(encounterId, entityId, e => restoreSpellUse(e, spellName)),
  };
};
