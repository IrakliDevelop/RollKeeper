'use client';

import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { usePlayerStore } from '@/store/playerStore';
import { useHydration } from '@/hooks/useHydration';
import ErrorBoundary from '@/components/ui/feedback/ErrorBoundary';
import { PlayerVttScreen } from '@/components/ui/campaign/player-vtt/PlayerVttScreen';
import { VttErrorFallback } from '@/components/ui/campaign/dm-vtt/VttErrorFallback';

function PlayerBattleMapPage() {
  const params = useParams();
  const search = useSearchParams();
  const code = params.code as string;
  const battleMapId = params.id as string;
  const characterId = search.get('character') ?? '';

  const hasHydrated = useHydration();
  const character = usePlayerStore(s =>
    s.characters.find(c => c.id === characterId)
  );

  if (!hasHydrated) return null;

  if (!characterId || !character) {
    return (
      <div className="bg-surface flex min-h-screen items-center justify-center">
        <p className="type-body text-body">
          Open the battle map from your character sheet&apos;s “Join map”
          banner.
        </p>
      </div>
    );
  }

  return (
    <ErrorBoundary fallback={<VttErrorFallback />}>
      <PlayerVttScreen
        followPresentation
        campaignCode={code}
        battleMapId={battleMapId}
        characterId={characterId}
      />
    </ErrorBoundary>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PlayerBattleMapPage />
    </Suspense>
  );
}
