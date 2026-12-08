import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('@/lib/indexeddb/characterCutoverSelection', async importOriginal => {
  const actual =
    await importOriginal<
      typeof import('@/lib/indexeddb/characterCutoverSelection')
    >();
  return {
    ...actual,
    isBrowserCharacterCutoverParticipant: () => true,
    readCharacterCutoverSelection: () => ({
      version: 1,
      namespace: 'guest',
      family: 'character',
      selectedAt: 'now',
      activatedEpoch: 1,
      activatedGeneration: 'active',
    }),
  };
});

vi.mock('@/lib/indexeddb/characterPersistenceBootstrap', () => ({
  bootstrapCharacterPersistence: vi.fn(async () => ({
    state: 'RECOVERY_REQUIRED',
    authority: 'indexedDB',
  })),
}));

vi.mock('@/store/playerStore', () => {
  const usePlayerStore = Object.assign(
    vi.fn(() => []),
    {
      persist: { rehydrate: vi.fn(async () => undefined) },
    }
  );
  return { usePlayerStore };
});
vi.mock('@/store/characterStore', () => ({
  useCharacterStore: {
    persist: { rehydrate: vi.fn(async () => undefined) },
  },
}));
vi.mock('@/components/ui/character/useCharacterAutomaticSync', () => ({
  CharacterAutomaticSyncProvider: ({ children }: { children: ReactNode }) =>
    children,
}));

import { PersistenceBootstrap } from '@/components/PersistenceBootstrap';

describe('PersistenceBootstrap recovery shell', () => {
  afterEach(() => {
    cleanup();
  });

  it('keeps the technical flag-off recovery screen', async () => {
    render(
      <PersistenceBootstrap>
        <p>children</p>
      </PersistenceBootstrap>
    );
    expect(
      await screen.findByRole('heading', { name: 'Recovery required' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/has not fallen back to an older localStorage copy/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Download current character data' })
    ).toBeInTheDocument();
  });
});
