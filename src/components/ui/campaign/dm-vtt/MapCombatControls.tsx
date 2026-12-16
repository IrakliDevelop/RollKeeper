'use client';

import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/feedback/dialog';
import { Button } from '@/components/ui/forms/button';
import { Checkbox } from '@/components/ui/forms/checkbox';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import {
  useMapCombatSetup,
  type MapCombatSetupOptions,
} from './useMapCombatSetup';

export function MapCombatControls(options: MapCombatSetupOptions) {
  const {
    activeEncounter,
    candidates,
    endCombat,
    error,
    handleConfirm,
    handleOpenChange,
    handleRollInitiative,
    open,
    participants,
    setInitiatives,
    setSelectedIds,
  } = useMapCombatSetup(options);
  const action = activeEncounter ? 'Add to combat' : 'Start combat';

  if (activeEncounter && !candidates.length) {
    return (
      <Button size="sm" onClick={() => endCombat(activeEncounter.id)}>
        End combat
      </Button>
    );
  }

  return (
    <>
      {activeEncounter && (
        <Button size="sm" onClick={() => endCombat(activeEncounter.id)}>
          End combat
        </Button>
      )}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          <Button size="sm">{action}</Button>
        </DialogTrigger>
        <DialogContent size="md" className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{action}</DialogTitle>
            <DialogDescription>
              Choose who joins the fight and enter their initiative.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {candidates.length === 0 ? (
              <p className="type-body text-muted">
                Add combatants to this map first.
              </p>
            ) : (
              <ul className="divide-divider divide-y">
                {candidates.map(({ entity, hidden, checked, initiative }) => (
                  <li
                    key={entity.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2"
                  >
                    <Checkbox
                      className="ml-2"
                      wrapperClassName="min-w-0 wrap-anywhere"
                      size="sm"
                      label={entity.name}
                      description={
                        hidden
                          ? 'Reveal this token to add it to combat.'
                          : undefined
                      }
                      checked={checked}
                      disabled={hidden}
                      onCheckedChange={value =>
                        setSelectedIds(previous => ({
                          ...previous,
                          [entity.id]: value,
                        }))
                      }
                    />
                    <NumberInput
                      wrapperClassName="w-20"
                      aria-label={`Initiative for ${entity.name}`}
                      value={initiative ?? undefined}
                      disabled={!checked}
                      allowEmpty
                      onChange={value =>
                        setInitiatives(previous => ({
                          ...previous,
                          [entity.id]: value ?? null,
                        }))
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
            {error && (
              <p className="type-small text-blood-text mt-2" role="alert">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter className="sm:flex-wrap">
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button
              onClick={handleRollInitiative}
              disabled={
                !participants.some(
                  ({ entity }) =>
                    entity.type !== 'player' && !entity.summonOwnerId
                )
              }
            >
              Roll NPC and monster initiative
            </Button>
            <Button
              variant="primary"
              disabled={!participants.length}
              onClick={handleConfirm}
            >
              {action}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
