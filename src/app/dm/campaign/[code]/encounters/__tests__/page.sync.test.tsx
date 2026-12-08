import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCharacterStore } from '@/store/characterStore';
import { useDmStore } from '@/store/dmStore';
import { useEncounterStore } from '@/store/encounterStore';

import CampaignEncountersPage from '../page';

vi.mock('next/navigation', () => ({
  useParams: () => ({ code: 'SYNTH1' }),
}));

const NOW = '2026-08-23T00:00:00.000Z';

function renderPage() {
  return render(<CampaignEncountersPage />);
}

describe('campaign encounters page', () => {
  beforeEach(() => {
    useCharacterStore.setState({ hasHydrated: true });
    useDmStore.setState({
      campaigns: [{ code: 'SYNTH1', name: 'Encounters', createdAt: NOW }],
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    useEncounterStore.setState({ encounters: [], encounterTombstones: {} });
    localStorage.clear();
  });

  it('shows the campaign crumb and the Encounters title', () => {
    useDmStore.setState({
      campaigns: [{ code: 'SYNTH1', name: 'Alpha Campaign', createdAt: NOW }],
    });

    renderPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Encounters' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Alpha Campaign' })
    ).toHaveAttribute('href', '/dm/campaign/SYNTH1');
    expect(
      screen.getByRole('link', { name: 'RollKeeper home' })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });
});
