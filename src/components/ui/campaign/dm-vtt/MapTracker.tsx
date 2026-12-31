import { useState } from 'react';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/feedback/dialog';
import { CombatScreen } from '@/components/ui/encounter/combat-screen/CombatScreen';
import { AddCombatantDialog } from '@/components/ui/encounter/combat-screen/AddCombatantDialog';
import { CombatConfigDialog } from '@/components/ui/encounter/CombatConfigDialog';
import { closeCombatArchive } from '@/components/ui/encounter/combatLogLifecycle';
import { mapCampaignPlayer } from '@/components/ui/encounter/mapCampaignPlayer';
import { useDmStore } from '@/store/dmStore';
import { useNPCStore } from '@/store/npcStore';
import { useEncounterStore } from '@/store/encounterStore';
import type { useDmVttScreen } from './DmVttScreen.hooks';
import type { EncounterEntity } from '@/types/encounter';
import { addTrackerCombatant } from './addTrackerCombatant';

type Props = {
  campaignCode: string;
  battleMapId: string;
  vtt: ReturnType<typeof useDmVttScreen>;
};

export function MapTracker(props: Props) {
  const { vtt } = props;
  const [config, setConfig] = useState(false);
  const openConfig = () => setConfig(true);
  return (
    <>
      {vtt.encounter?.isActive && vtt.actions ? (
        <ActiveTracker
          key={vtt.encounter.id}
          {...props}
          onConfig={openConfig}
        />
      ) : (
        <Button
          size="sm"
          variant="ghost"
          leftIcon={<Settings size={14} />}
          onClick={openConfig}
        >
          Combat settings
        </Button>
      )}
      <CombatConfigDialog open={config} onOpenChange={setConfig} />
    </>
  );
}

// Keep the canvas mounted and use its existing initiative publisher. Mounting
// EncounterView here would publish a second, unfiltered copy to players.
function ActiveTracker({
  campaignCode,
  battleMapId,
  vtt,
  onConfig,
}: Props & { onConfig: () => void }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const campaign = useDmStore(s => s.getCampaign(campaignCode));
  const npcs = useNPCStore(s => s.npcsByCampaign[campaignCode]);
  const { encounter, actions, players } = vtt;
  if (!encounter || !actions) return null;
  const id = encounter.id;
  function update(entityId: string, updates: Partial<EncounterEntity>) {
    const actor = encounter?.entities.find(e => e.id === entityId);
    if (
      actor &&
      ('color' in updates ||
        'chessPiece' in updates ||
        'tokenSize' in updates ||
        'avatarUrl' in updates)
    ) {
      vtt.updateTokenIdentity(actor, updates);
    } else actions?.onUpdate(entityId, updates);
  }
  const present = new Set(
    vtt.linkedEntities
      .filter(e => e.type === 'player')
      .map(e => e.playerCharacterId)
  );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        size="sm"
        variant="secondary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Full tracker
      </Button>
      <DialogContent
        size="full"
        className="h-[90dvh] gap-0 overflow-hidden p-0"
        showCloseButton={false}
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Encounter tracker</DialogTitle>
        <CombatScreen
          encounter={encounter}
          actions={{ ...actions, onUpdate: update }}
          playerSyncMap={Object.fromEntries(
            players.map(p => [p.playerId, p.lastSynced])
          )}
          customCounterLabel={campaign?.customCounterLabel}
          playerCounterValues={campaign?.playerCounters}
          onBack={() => setOpen(false)}
          onRename={name =>
            useEncounterStore.getState().updateEncounter(id, { name })
          }
          onOpenAdd={() => setAdding(true)}
          onOpenConfig={onConfig}
          onNextTurn={vtt.handleNextTurn}
          onPrevTurn={vtt.handlePrevTurn}
          onEndCombat={() => {
            useEncounterStore.getState().endCombat(id);
            closeCombatArchive(id);
          }}
          activeOnly
        />
        <AddCombatantDialog
          open={adding}
          onOpenChange={setAdding}
          campaignCode={campaignCode}
          npcs={npcs ?? []}
          playerColors={campaign?.playerColors}
          campaignPlayers={players
            .filter(p => !present.has(p.playerId))
            .map(mapCampaignPlayer)}
          onAddEntity={entity =>
            addTrackerCombatant(campaignCode, battleMapId, id, entity)
          }
        />
      </DialogContent>
    </Dialog>
  );
}
