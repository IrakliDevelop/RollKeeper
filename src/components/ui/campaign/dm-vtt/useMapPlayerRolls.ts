import { useEffect, useState } from 'react';
import { useDmInitiativeSync } from '@/hooks/useDmInitiativeSync';
import { resolveSubmissionTargets } from '@/utils/initiativeSubmission';
import type { EncounterEntity } from '@/types/encounter';
import type { InitiativeSubmission } from '@/types/sharedState';

interface Options {
  campaignCode: string;
  battleMapId: string;
  dmId: string;
  enabled: boolean;
  players: EncounterEntity[];
  setInitiatives: React.Dispatch<
    React.SetStateAction<Record<string, number | null>>
  >;
}

export function useMapPlayerRolls({
  campaignCode,
  battleMapId,
  dmId,
  enabled,
  players,
  setInitiatives,
}: Options) {
  const { pushInitiativeRequest } = useDmInitiativeSync({ campaignCode, dmId });
  const [request, setRequest] = useState<{
    id: string;
    targets: EncounterEntity[];
    selection: string;
  } | null>(null);
  const [waiting, setWaiting] = useState<string[]>([]);
  const [error, setError] = useState('');
  const selection = JSON.stringify(
    players.map(p => [p.id, p.playerCharacterId])
  );
  const active = enabled && request?.selection === selection ? request : null;

  useEffect(() => {
    if (!active) {
      setRequest(null);
      setError('');
      return;
    }
    const { id, targets } = active;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const pending = new Set(targets.map(p => p.id));
    const prompt = {
      requestId: id,
      encounterId: battleMapId,
      battleMapId,
      encounterName: 'the upcoming fight',
      requestedAt: Date.now(),
      playerIds: targets.flatMap(p =>
        p.playerCharacterId ? [p.playerCharacterId] : []
      ),
    };
    const clear = () => pushInitiativeRequest(null, id);
    async function poll() {
      if (Date.now() - prompt.requestedAt >= 600_000) {
        setError(
          'The request expired. Request rolls again or enter totals manually.'
        );
        return;
      }
      try {
        const response = await fetch(
          `/api/campaign/${campaignCode}/initiative-submission`
        );
        if (!response.ok) throw new Error();
        const { submissions } = (await response.json()) as {
          submissions: Record<string, InitiativeSubmission>;
        };
        if (cancelled) return;
        const { apply } = resolveSubmissionTargets(submissions, prompt, {
          id: battleMapId,
          entities: targets,
          isActive: false,
        });
        // Never consume another tracker's submissions or replay an old
        // total over a manual correction while waiting for the rest.
        const fresh = apply.filter(a => pending.delete(a.entityId));
        if (fresh.length) {
          setInitiatives(prev => ({
            ...prev,
            ...Object.fromEntries(fresh.map(a => [a.entityId, a.value])),
          }));
          setWaiting([...pending]);
        }
        setError('');
      } catch {
        if (!cancelled) setError('Couldn’t check player rolls. Retrying…');
      }
      if (!cancelled && pending.size)
        timer = setTimeout(() => void poll(), 2000);
    }
    const sending = pushInitiativeRequest(prompt);
    void sending.then(ok => {
      if (cancelled) return;
      if (!ok) {
        setError('Couldn’t request rolls. Check the shared map and try again.');
        return;
      }
      setInitiatives(previous => ({
        ...previous,
        ...Object.fromEntries(targets.map(p => [p.id, null])),
      }));
      void poll();
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      void sending.then(clear);
    };
  }, [
    active,
    battleMapId,
    campaignCode,
    pushInitiativeRequest,
    setInitiatives,
  ]);

  function requestRolls() {
    if (!enabled || !players.length) return;
    setWaiting(players.map(p => p.id));
    setError('');
    setRequest({ id: crypto.randomUUID(), targets: players, selection });
  }

  return {
    requestRolls,
    requested: !!active,
    error,
    waitingNames: players.filter(p => waiting.includes(p.id)).map(p => p.name),
  };
}
