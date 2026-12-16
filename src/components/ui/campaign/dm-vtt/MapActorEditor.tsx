import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/feedback/dialog';
import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { StatBlockEditor } from '@/components/ui/encounter/combat-screen/AddCombatantDialog/StatBlockEditor';
import {
  createCustomEditDraft,
  type MonsterEditDraft,
} from '@/components/ui/encounter/combat-screen/AddCombatantDialog/monsterEditDraft';
import { useBattleMapStore } from '@/store/battleMapStore';
import { editCombatant } from '@/store/encounter/editCombatant';
import type { Encounter, EncounterEntity } from '@/types/encounter';

type Props = {
  campaignCode: string;
  battleMapId: string;
  actor?: EncounterEntity;
  encounter: Encounter | null;
};

export function MapActorEditor({ actor, encounter, ...target }: Props) {
  if (
    !actor ||
    actor.type === 'player' ||
    encounter?.entities.some(e => e.id === actor.id)
  )
    return null;
  return <Editor key={actor.id} actor={actor} {...target} />;
}

function seed(actor: EncounterEntity): MonsterEditDraft {
  return {
    ...createCustomEditDraft(actor.initiativeModifier),
    ...(actor.monsterStatBlock && {
      statBlock: structuredClone(actor.monsterStatBlock),
    }),
    initiativeDirty: true,
    proficiencyDirty: true,
    proficiencyBonus: actor.proficiencyBonus ?? 2,
  };
}

function Editor({
  actor,
  campaignCode,
  battleMapId,
}: Omit<Props, 'actor' | 'encounter'> & { actor: EncounterEntity }) {
  const [open, setOpen] = useState(false);
  const [hp, setHp] = useState(actor.currentHp);
  const [max, setMax] = useState(actor.maxHp);
  const [ac, setAc] = useState(actor.armorClass);
  const [init, setInit] = useState(actor.initiativeModifier);
  const [draft, setDraft] = useState<MonsterEditDraft | null>(null);
  const [editing, setEditing] = useState(false);
  function start() {
    setHp(actor.currentHp);
    setMax(actor.maxHp);
    setAc(actor.armorClass);
    setInit(actor.initiativeModifier);
    setEditing(false);
    setDraft(null);
    setOpen(true);
  }
  function save() {
    const store = useBattleMapStore.getState();
    const actors = store.getBattleMap(campaignCode, battleMapId)?.actors;
    if (!actors) return;
    store.updateBattleMap(campaignCode, battleMapId, {
      actors: actors.map(a =>
        a.id === actor.id
          ? editCombatant(a, {
              currentHp: Math.min(max, hp),
              maxHp: max,
              armorClass: ac,
              initiativeModifier: init,
              ...(draft && {
                monsterStatBlock: draft.statBlock,
                proficiencyBonus: draft.proficiencyBonus,
              }),
            })
          : a
      ),
      updatedAt: new Date().toISOString(),
    });
    setOpen(false);
  }
  function changeDraft(d: MonsterEditDraft) {
    setDraft(d);
    setInit(d.initiativeModifier);
  }
  return (
    <>
      <Button size="sm" fullWidth onClick={start}>
        <span className="truncate">Edit {actor.name}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[85vh] sm:max-w-2xl"
          aria-describedby={undefined}
        >
          <DialogHeader>
            <DialogTitle>Edit {actor.name}</DialogTitle>
          </DialogHeader>
          <DialogBody className="min-h-0 overflow-y-auto">
            {editing && draft ? (
              <StatBlockEditor
                monsterName={actor.name}
                draft={draft}
                onDraftChange={changeDraft}
                onReset={() => changeDraft(seed(actor))}
                onBack={() => setEditing(false)}
                resetLabel="Reset changes"
              />
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <NumberInput
                    label="Current HP"
                    min={0}
                    value={hp}
                    onChange={v => setHp(v ?? 0)}
                  />
                  <NumberInput
                    label="Max HP"
                    min={1}
                    value={max}
                    onChange={v => setMax(v ?? 1)}
                  />
                  <NumberInput
                    label="AC"
                    min={0}
                    value={ac}
                    onChange={v => setAc(v ?? 0)}
                  />
                  <NumberInput
                    label="Initiative modifier"
                    value={init}
                    onChange={v => setInit(v ?? 0)}
                  />
                </div>
                <Button
                  onClick={() => {
                    setDraft({
                      ...(draft ?? seed(actor)),
                      initiativeModifier: init,
                    });
                    setEditing(true);
                  }}
                >
                  Edit stat block
                </Button>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={save}>
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
