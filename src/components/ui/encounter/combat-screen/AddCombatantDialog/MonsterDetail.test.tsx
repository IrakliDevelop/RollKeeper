// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import { MonsterDetail } from './MonsterDetail';
import { createMockProcessedMonster } from '@/test/helpers';

afterEach(cleanup);

function renderDetail(
  overrides: Parameters<typeof createMockProcessedMonster>[0]
) {
  const noop = vi.fn();
  render(
    <MonsterDetail
      selected={createMockProcessedMonster(overrides)}
      hp=""
      onHpChange={noop}
      ac="10"
      onAcChange={noop}
      count={1}
      onCountChange={noop}
      hideName={false}
      onHideNameChange={noop}
      playerAlias=""
      onPlayerAliasChange={noop}
      disposition="enemy"
      onDispositionChange={noop}
      onBack={noop}
      onEditStatBlock={noop}
      hasEdits={false}
    />
  );
}

describe('MonsterDetail HP hint', () => {
  it('shows the stat block HP text when it has no fixed number', () => {
    renderDetail({
      hpAverage: 0,
      hpSpecial: '40 + 10 for each spell level above 4th',
    });
    expect(
      screen.getByText(
        'Stat block HP: “40 + 10 for each spell level above 4th”. Enter HP, or it starts at 1.'
      )
    ).toBeInTheDocument();
  });

  it('says so when the stat block has no HP', () => {
    renderDetail({ hpAverage: 0 });
    expect(
      screen.getByText('The stat block has no HP. Enter HP, or it starts at 1.')
    ).toBeInTheDocument();
  });

  it('shows no hint for a creature with HP', () => {
    renderDetail({});
    expect(screen.queryByText(/Enter HP, or it starts at 1/)).toBeNull();
  });
});
