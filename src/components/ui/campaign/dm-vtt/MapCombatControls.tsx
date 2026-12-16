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

function rollStatus(
  canPublish: boolean,
  hasPlayers: boolean,
  rolls: ReturnType<typeof useMapCombatSetup>['rolls']
) {
  if (!canPublish) return 'Show this map to players to request rolls.';
  if (!hasPlayers) return 'Select a linked player to request rolls.';
  if (rolls.error) return rolls.error;
  if (!rolls.requested) return null;
  return rolls.waitingNames.length
    ? 'Waiting for ' + rolls.waitingNames.join(', ')
    : 'All player rolls received.';
}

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
    players,
    rolls,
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
            {candidates.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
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
                {!activeEncounter && (
                  <Button
                    size="sm"
                    disabled={!options.canPublish || !players.length}
                    onClick={rolls.requestRolls}
                  >
                    {rolls.requested
                      ? 'Re-request player rolls'
                      : 'Request player rolls'}
                  </Button>
                )}
              </div>
            )}
            {!activeEncounter && candidates.length > 0 && (
              <p
                role="status"
                className="type-small text-muted max-h-16 overflow-y-auto wrap-anywhere empty:hidden"
              >
                {rollStatus(options.canPublish, players.length > 0, rolls)}
              </p>
            )}
          </DialogHeader>
          <DialogBody>
            {candidates.length === 0 ? (
              <p className="type-body text-muted">
                Add combatants to this map first.
              </p>
            ) : (
              <ul className="divide-divider divide-y pr-1.5">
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
