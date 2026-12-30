import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SpellcastingBlock } from '../SpellcastingBlock';
import type { MonsterSpellcasting } from '@/types/encounter';

afterEach(cleanup);

const SC: MonsterSpellcasting = {
  ability: 'Intelligence',
  dc: 15,
  toHit: 7,
  atWill: ['fire bolt'],
  perDay: {},
  slots: { '1': { max: 4, used: 1 }, '3': { max: 2, used: 2 } },
  usedSpells: {},
};

describe('SpellcastingBlock', () => {
  it('shows slots read-only without handlers', () => {
    render(<SpellcastingBlock spellcasting={SC} />);
    expect(
      screen.getByRole('img', { name: '3 of 4 level 1 slots available' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('spends an available slot and restores a spent one', async () => {
    const user = userEvent.setup();
    const onAdjustSlot = vi.fn();
    render(<SpellcastingBlock spellcasting={SC} onAdjustSlot={onAdjustSlot} />);
    const level1 = screen.getByRole('group', {
      name: '3 of 4 level 1 slots available',
    });
    await user.click(
      within(level1).getAllByRole('button', { name: 'Spend a level 1 slot' })[0]
    );
    expect(onAdjustSlot).toHaveBeenLastCalledWith(1, 1);
    await user.click(
      screen.getAllByRole('button', { name: 'Restore a level 3 slot' })[0]
    );
    expect(onAdjustSlot).toHaveBeenLastCalledWith(3, -1);
  });

  it('changes slot totals and adds a level behind its own Edit slots toggle', async () => {
    const user = userEvent.setup();
    const onSetSlotMax = vi.fn();
    render(
      <SpellcastingBlock
        spellcasting={SC}
        onAdjustSlot={vi.fn()}
        onSetSlotMax={onSetSlotMax}
      />
    );
    expect(
      screen.queryByRole('button', { name: 'Add a level 1 slot' })
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit slots' }));
    await user.click(
      screen.getByRole('button', { name: 'Add a level 1 slot' })
    );
    expect(onSetSlotMax).toHaveBeenLastCalledWith(1, 5);
    await user.click(
      screen.getByRole('button', { name: 'Remove a level 3 slot' })
    );
    expect(onSetSlotMax).toHaveBeenLastCalledWith(3, 1);
    await user.click(screen.getByRole('button', { name: 'Add level 2 slot' }));
    expect(onSetSlotMax).toHaveBeenLastCalledWith(2, 1);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(
      screen.queryByRole('button', { name: 'Add level 2 slot' })
    ).toBeNull();
  });

  it('follows the surrounding edit mode when given one', () => {
    const noSlots = { ...SC, slots: undefined };
    const { rerender } = render(
      <SpellcastingBlock
        spellcasting={noSlots}
        onAdjustSlot={vi.fn()}
        onSetSlotMax={vi.fn()}
        editing={false}
      />
    );
    expect(screen.queryByText('Spell slots')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit slots' })).toBeNull();
    rerender(
      <SpellcastingBlock
        spellcasting={noSlots}
        onAdjustSlot={vi.fn()}
        onSetSlotMax={vi.fn()}
        editing
      />
    );
    expect(
      screen.getByRole('button', { name: 'Add level 1 slot' })
    ).toBeInTheDocument();
  });
});
