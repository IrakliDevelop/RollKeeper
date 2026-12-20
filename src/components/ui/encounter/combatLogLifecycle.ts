import { useCombatLogStore } from '@/store/combatLogStore';

// A second active encounter can own the global pointer. Only close this fight's archive.
export function closeCombatArchive(
  encounterId: string,
  {
    activeArchiveId,
    getLatestArchiveForEncounter,
    endArchive,
    setActiveArchive,
  }: {
    activeArchiveId: string | null;
    getLatestArchiveForEncounter: (id: string) => { archiveId: string } | null;
    endArchive: (id: string) => void;
    setActiveArchive: (id: string | null) => void;
  } = useCombatLogStore.getState()
) {
  const archive = getLatestArchiveForEncounter(encounterId);
  if (!archive) return;
  endArchive(archive.archiveId);
  if (activeArchiveId === archive.archiveId) setActiveArchive(null);
}
