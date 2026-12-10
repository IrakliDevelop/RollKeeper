import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { SpellcastingStats } from '@/components/SpellcastingStats';
import CurrencyManager from '@/components/ui/game/CurrencyManager';
import TemporaryBuffsManager from '@/components/ui/game/TemporaryBuffsManager';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter, makeWizard } from '@/utils/__tests__/test-utils';

// Components that read the character store must refresh when the character
// changes through real store actions, and (since they select only what they
// read) must not re-render when unrelated store state such as the save status
// changes.

const store = () => useCharacterStore.getState();

beforeEach(() => {
  useCharacterStore.setState({
    character: makeCharacter({
      currency: { copper: 0, silver: 0, electrum: 0, gold: 5, platinum: 0 },
    }),
    saveStatus: 'saved',
    hasUnsavedChanges: false,
    lastSaved: null,
  });
});

afterEach(cleanup);

describe('character store subscribers refresh on character changes', () => {
  it('CurrencyManager shows coins added through the store', () => {
    const { container } = render(<CurrencyManager />);
    expect(container.textContent).toContain('Gold5 gp');

    act(() => store().addCurrency('gold', 7));

    expect(container.textContent).toContain('Gold12 gp');
  });

  it('TemporaryBuffsManager lists a buff added through the store', () => {
    render(<TemporaryBuffsManager />);
    expect(screen.queryByText('Bless')).toBeNull();

    act(() => store().addBuff({ name: 'Bless', effects: [], isActive: true }));

    expect(screen.getByText('Bless')).toBeInTheDocument();
  });

  it('SpellcastingStats recomputes derived stats when an ability changes', () => {
    useCharacterStore.setState({ character: makeWizard() });
    render(<SpellcastingStats />);
    expect(screen.getByText('+7')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();

    act(() => store().updateAbilityScore('intelligence', 20));

    expect(screen.getByText('+8')).toBeInTheDocument();
    expect(screen.getByText('16')).toBeInTheDocument();
    expect(screen.queryByText('+7')).toBeNull();
  });
});

describe('character store subscribers skip unrelated store changes', () => {
  it('CurrencyManager does not re-render when only the save status changes', () => {
    let commits = 0;
    render(
      <Profiler id="currency" onRender={() => commits++}>
        <CurrencyManager />
      </Profiler>
    );
    const afterMount = commits;

    act(() => store().setSaveStatus('saving'));
    act(() => {
      useCharacterStore.setState({
        hasUnsavedChanges: true,
        lastSaved: new Date(0),
      });
    });
    expect(commits).toBe(afterMount);

    act(() => store().addCurrency('gold', 1));
    expect(commits).toBe(afterMount + 1);
  });
});
