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

  describe('casting named spells', () => {
    const CASTER: MonsterSpellcasting = {
      ...SC,
      perDay: { '1': ['darkness', 'faerie fire'] },
      usedSpells: { darkness: 1 },
      slots: {
        '1': { max: 2, used: 2 },
        '2': { max: 1, used: 0 },
        '3': { max: 1, used: 1 },
      },
      spellsByLevel: { '1': ['shield'], '3': ['fireball'] },
    };

    it('lists spell names as text without a cast handler', () => {
      render(<SpellcastingBlock spellcasting={CASTER} />);
      expect(screen.getByText('shield')).toBeInTheDocument();
      expect(screen.getByText('fireball')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Cast/ })).toBeNull();
    });

    it('casts, upcasts and disables by what is left', async () => {
      const user = userEvent.setup();
      const onCastSpell = vi.fn();
      render(
        <SpellcastingBlock spellcasting={CASTER} onCastSpell={onCastSpell} />
      );
      const shield = screen.getByRole('button', {
        name: 'Cast shield at level 2',
      });
      expect(shield).toHaveTextContent('Cast at level 2');
      await user.click(shield);
      expect(onCastSpell).toHaveBeenLastCalledWith({
        kind: 'slot',
        spellName: 'shield',
        level: 1,
      });
      expect(
        screen.getByRole('button', { name: 'Cast fireball' })
      ).toBeDisabled();
    });

    it('shows per-day uses left and casts one', async () => {
      const user = userEvent.setup();
      const onCastSpell = vi.fn();
      render(
        <SpellcastingBlock spellcasting={CASTER} onCastSpell={onCastSpell} />
      );
      const perDay = screen.getByRole('list', { name: '1/day spells' });
      expect(within(perDay).getByText('0 left')).toBeInTheDocument();
      expect(
        within(perDay).getByRole('button', { name: 'Cast darkness' })
      ).toBeDisabled();
      await user.click(
        within(perDay).getByRole('button', { name: 'Cast faerie fire' })
      );
      expect(onCastSpell).toHaveBeenLastCalledWith({
        kind: 'perDay',
        spellName: 'faerie fire',
      });
    });

    it('undoes a per-day cast only when a use is spent', async () => {
      const user = userEvent.setup();
      const onRestoreSpellUse = vi.fn();
      render(
        <SpellcastingBlock
          spellcasting={CASTER}
          onCastSpell={vi.fn()}
          onRestoreSpellUse={onRestoreSpellUse}
        />
      );
      expect(
        screen.queryByRole('button', { name: 'Restore a use of faerie fire' })
      ).toBeNull();
      await user.click(
        screen.getByRole('button', { name: 'Restore a use of darkness' })
      );
      expect(onRestoreSpellUse).toHaveBeenCalledWith('darkness');
    });
  });
});
