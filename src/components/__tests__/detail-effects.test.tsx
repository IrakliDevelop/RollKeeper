// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DetailEffects } from '@/components/ui/encounter/combat-screen/detail/DetailEffects';
import { useDmStore } from '@/store/dmStore';
import { useEncounterStore } from '@/store/encounterStore';
import { UI_PREFS_KEY } from '@/hooks/useUiPrefs';
import { createMockEncounter } from '@/test/helpers';
import { DEFAULT_COMBAT_CONFIG } from '@/types/encounter';
import type { CustomCondition, MonsterStatBlock } from '@/types/encounter';
import type { EncounterEntity } from '@/types/encounter';
import type { EntityActions } from '@/components/ui/encounter/combat-screen/types';

vi.mock('@/hooks/useOfficialConditions', () => ({
  useOfficialConditions: () => ({ conditions: [], loading: false }),
}));
vi.mock('@/hooks/usePaletteSpellEffects', () => ({
  usePaletteSpellEffects: () => ({ effects: [], loading: false }),
}));

// Most tests read the one-line summaries, so they run with descriptions on.
beforeEach(() => {
  localStorage.setItem(
    UI_PREFS_KEY,
    JSON.stringify({ effectDescriptions: true })
  );
});
afterEach(() => {
  cleanup();
  localStorage.removeItem(UI_PREFS_KEY);
});

function makeActions(): EntityActions {
  return {
    onUpdate: vi.fn(),
    onRemove: vi.fn(),
    onDamage: vi.fn(),
    onHeal: vi.fn(),
    onAddTempHp: vi.fn(),
    onSetMaxHp: vi.fn(),
    onAddCondition: vi.fn(),
    onRemoveCondition: vi.fn(),
    onSetConditionRounds: vi.fn(),
    onUseAbility: vi.fn(),
    onRestoreAbility: vi.fn(),
    onSpendResource: vi.fn(() => true),
    onRestoreResource: vi.fn(),
    onUseLegendaryAction: vi.fn(),
    onResetLegendaryActions: vi.fn(),
    onSetConcentration: vi.fn(),
    onUseLairAction: vi.fn(),
    onSetInitiative: vi.fn(),
    onLongRest: vi.fn(),
    onShortRest: vi.fn(),
  };
}

const entity: EncounterEntity = {
  id: 'npc-1',
  type: 'npc',
  name: 'Guard',
  initiative: 12,
  initiativeModifier: 1,
  currentHp: 11,
  maxHp: 11,
  tempHp: 0,
  armorClass: 16,
  conditions: [],
};

describe('DetailEffects — combatConfig.customConditions selector', () => {
  beforeEach(() => {
    useEncounterStore.setState({
      encounters: [],
      activeEncounterId: null,
      combatConfig: DEFAULT_COMBAT_CONFIG,
    });
  });

  it('uses keyboard tabs, visible descriptions, and survives missing legacy conditions', async () => {
    const user = userEvent.setup();
    render(
      <DetailEffects
        entity={{ ...entity, conditions: undefined as never }}
        actions={makeActions()}
      />
    );
    const conditionsTab = screen.getByRole('tab', { name: 'Conditions' });
    conditionsTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Buffs' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Buffs' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await user.keyboard('{ArrowLeft}');
    expect(conditionsTab).toHaveFocus();
  });

  it('gives concurrent detail panes distinct tab and panel ids', () => {
    render(
      <>
        <DetailEffects entity={entity} actions={makeActions()} />
        <DetailEffects
          entity={{ ...entity, id: 'npc-2' }}
          actions={makeActions()}
        />
      </>
    );
    const tabs = screen.getAllByRole('tab', { name: 'Conditions' });
    expect(tabs).toHaveLength(2);
    expect(tabs[0].id).not.toBe(tabs[1].id);
    for (const tab of tabs) {
      expect(
        document.getElementById(tab.getAttribute('aria-controls')!)
      ).toBeInTheDocument();
    }
  });

  it('renders without an update loop when persisted combatConfig lacks customConditions (legacy data)', () => {
    // Pre-custom-statuses localStorage hydrates a combatConfig without the
    // field; the selector fallback must stay referentially stable or React's
    // useSyncExternalStore loops ("The result of getSnapshot should be cached").
    useEncounterStore.setState({
      combatConfig: {
        enemyHpDisplay: 'off',
        hpStateBands: [],
        enemyConditionsDisplay: 'off',
      },
    });

    expect(() =>
      render(<DetailEffects entity={entity} actions={makeActions()} />)
    ).not.toThrow();
    expect(screen.getByText('Conditions')).toBeTruthy();
  });

  it('renders defined custom statuses in the conditions palette', () => {
    useEncounterStore.setState({
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        customConditions: [
          {
            id: 'cc-fate',
            name: 'Marked by Fate',
            description: '',
            icon: 'trending-down',
            kind: 'debuff',
          },
        ],
      },
    });

    render(<DetailEffects entity={entity} actions={makeActions()} />);
    expect(screen.getByText('Marked by Fate')).toBeTruthy();
  });

  it('shows a short plain summary instead of raw rules markup', () => {
    useEncounterStore.setState({
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        customConditions: [
          {
            id: 'cc-markup',
            name: 'Fogged',
            icon: 'eye-off',
            kind: 'debuff',
            description:
              "<strong>Can't See</strong> **Blinded.** A long rules paragraph.",
          },
        ],
      },
    });
    render(<DetailEffects entity={entity} actions={makeActions()} />);
    const summary = screen.getByText(/Can't See/);
    expect(summary).toHaveClass('line-clamp-1');
    expect(summary).not.toHaveTextContent(/<|\*\*/);
  });

  it('keeps focus on the applied effect when its button becomes an active badge', async () => {
    const user = userEvent.setup();
    useEncounterStore.setState({
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        customConditions: [
          {
            id: 'cc-web',
            name: 'Webbed',
            icon: 'link',
            kind: 'debuff',
            description: '',
          },
        ],
      },
    });
    function Harness() {
      const [active, setActive] = useState<EncounterEntity>(entity);
      const actions = makeActions();
      actions.onAddCondition = vi.fn((_id, condition) =>
        setActive(previous => ({
          ...previous,
          conditions: [{ id: 'applied-web', ...condition }],
        }))
      );
      return <DetailEffects entity={active} actions={actions} />;
    }
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Webbed' }));
    expect(screen.getByText('Webbed · Active').parentElement).toHaveFocus();
  });

  const webbed: CustomCondition = {
    id: 'cc-web',
    name: 'Webbed',
    description: 'Restrained by sticky webbing.',
    icon: 'link',
    kind: 'debuff',
  };

  function blockWith(conditions: CustomCondition[]): MonsterStatBlock {
    return {
      str: 10,
      dex: 10,
      con: 10,
      int: 10,
      wis: 10,
      cha: 10,
      saves: '',
      skills: '',
      speed: '30 ft.',
      resistances: '',
      immunities: '',
      vulnerabilities: '',
      conditionImmunities: [],
      senses: '',
      passivePerception: 10,
      traits: [],
      actions: [],
      reactions: [],
      bonusActions: [],
      lairActions: [],
      cr: '1',
      type: 'Beast',
      size: 'Large',
      languages: '',
      alignment: '',
      hpFormula: '',
      inflictableConditions: conditions,
    };
  }

  it('shows library icons, and files buff-kind entries under the Buffs tab', async () => {
    const user = userEvent.setup();
    useEncounterStore.setState({
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        customConditions: [
          webbed,
          {
            id: 'cc-ward',
            name: 'Warded',
            description: '',
            icon: 'shield-plus',
            kind: 'buff',
          },
        ],
      },
    });
    render(<DetailEffects entity={entity} actions={makeActions()} />);

    const chip = screen.getByRole('button', { name: 'Webbed' });
    expect(chip.querySelector('.lucide-link')).not.toBeNull();
    expect(screen.getByText('Restrained by sticky webbing.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Warded' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Buffs' }));
    expect(
      screen
        .getByRole('button', { name: 'Warded' })
        .querySelector('.lucide-shield-plus')
    ).not.toBeNull();
  });

  it('lists creature conditions once in a "From creatures" row and applies them with their source', async () => {
    const user = userEvent.setup();
    const spider: EncounterEntity = {
      ...entity,
      id: 'spider-1',
      type: 'monster',
      name: 'Giant Spider',
      monsterStatBlock: blockWith([webbed]),
    };
    useEncounterStore.setState({
      encounters: [
        createMockEncounter({
          id: 'enc-1',
          entities: [
            spider,
            { ...spider, id: 'spider-2', name: 'Giant Spider 2' },
            entity,
          ],
        }),
      ],
      activeEncounterId: 'enc-1',
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        // Same id, edited in the library → the library version wins.
        customConditions: [{ ...webbed, name: 'Web Snare' }],
      },
    });
    const actions = makeActions();
    render(<DetailEffects entity={entity} actions={actions} />);

    expect(screen.getByText('From creatures')).toBeTruthy();
    const chips = screen.getAllByRole('button', {
      name: 'Apply Web Snare (from Giant Spider)',
    });
    expect(chips).toHaveLength(1);
    await user.click(chips[0]);

    expect(actions.onAddCondition).toHaveBeenCalledWith('npc-1', {
      name: 'Web Snare',
      description: 'Restrained by sticky webbing.',
      icon: 'link',
      kind: 'debuff',
      source: 'dm',
      origin: 'custom',
      sourceEntity: 'Giant Spider',
    });
  });

  it('renders no "From creatures" row when no combatant inflicts anything', () => {
    useEncounterStore.setState({
      encounters: [createMockEncounter({ id: 'enc-1', entities: [entity] })],
      activeEncounterId: 'enc-1',
    });
    render(<DetailEffects entity={entity} actions={makeActions()} />);
    expect(screen.queryByText('From creatures')).toBeNull();
  });
});

describe('DetailEffects — compact palette', () => {
  beforeEach(() => {
    localStorage.removeItem(UI_PREFS_KEY);
    useEncounterStore.setState({
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        customConditions: [
          {
            id: 'cc-web',
            name: 'Webbed',
            description: 'Restrained by sticky webbing.',
            icon: 'link',
            kind: 'debuff',
          },
        ],
      },
    });
  });

  it('shows effect names only by default and the summary on demand', async () => {
    const user = userEvent.setup();
    render(<DetailEffects entity={entity} actions={makeActions()} />);

    expect(screen.queryByText('Restrained by sticky webbing.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Webbed' })).toHaveAttribute(
      'title',
      'Restrained by sticky webbing.'
    );

    await user.click(screen.getByRole('switch', { name: 'Show descriptions' }));
    expect(screen.getByText('Restrained by sticky webbing.')).toBeVisible();
    expect(
      JSON.parse(localStorage.getItem(UI_PREFS_KEY) ?? '{}')
    ).toMatchObject({ effectDescriptions: true });
  });
});

describe('DetailEffects — campaign custom conditions', () => {
  const marked: CustomCondition = {
    id: 'cc-marked',
    name: 'Marked',
    description: 'Hunted by the cult.',
    icon: 'trending-down',
    kind: 'debuff',
  };

  beforeEach(() => {
    useDmStore.setState({
      campaigns: [
        {
          code: 'CAMP1',
          name: 'Camp',
          createdAt: '2026-01-01T00:00:00.000Z',
          customConditions: [marked],
        },
      ],
    });
    useEncounterStore.setState({
      encounters: [
        createMockEncounter({
          id: 'enc-1',
          campaignCode: 'CAMP1',
          entities: [entity],
        }),
      ],
      activeEncounterId: 'enc-1',
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        customConditions: [
          { ...marked, id: 'cc-device-marked', description: 'Device copy' },
          {
            id: 'cc-hexed',
            name: 'Hexed',
            description: '',
            icon: 'trending-down',
            kind: 'debuff',
          },
        ],
      },
    });
  });

  it('lists campaign conditions first and skips device entries with the same name', () => {
    render(<DetailEffects entity={entity} actions={makeActions()} />);
    expect(screen.getAllByRole('button', { name: 'Marked' })).toHaveLength(1);
    expect(screen.getByText('Hunted by the cult.')).toBeVisible();
    expect(screen.queryByText('Device copy')).toBeNull();
    expect(screen.getByRole('button', { name: 'Hexed' })).toBeTruthy();
  });

  it('offers no campaign library outside a campaign encounter', () => {
    useEncounterStore.setState({
      encounters: [createMockEncounter({ id: 'enc-1', entities: [entity] })],
    });
    render(<DetailEffects entity={entity} actions={makeActions()} />);
    expect(screen.queryByText('Hunted by the cult.')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Add and save to campaign' })
    ).toBeNull();
  });

  it('applies a typed effect and saves it to the campaign in one action', async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    render(<DetailEffects entity={entity} actions={actions} />);
    await user.type(
      screen.getByRole('textbox', { name: 'Custom effect name' }),
      ' Soaked '
    );
    await user.click(
      screen.getByRole('button', { name: 'Add and save to campaign' })
    );
    const saved = useDmStore.getState().getCampaign('CAMP1')?.customConditions;
    expect(saved?.map(c => c.name)).toEqual(['Marked', 'Soaked']);
    expect(actions.onAddCondition).toHaveBeenCalledWith(
      'npc-1',
      expect.objectContaining({
        name: 'Soaked',
        kind: 'neutral',
        source: 'dm',
        origin: 'custom',
      })
    );
    expect(
      screen.getByRole('textbox', { name: 'Custom effect name' })
    ).toHaveValue('');
    // The saved entry now sits in the palette for the next creature.
    expect(screen.getByRole('button', { name: 'Soaked' })).toBeTruthy();
  });

  it('applies the existing campaign entry when the typed name is already saved', async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    render(<DetailEffects entity={entity} actions={actions} />);
    await user.type(
      screen.getByRole('textbox', { name: 'Custom effect name' }),
      'marked'
    );
    await user.click(
      screen.getByRole('button', { name: 'Add and save to campaign' })
    );
    expect(
      useDmStore.getState().getCampaign('CAMP1')?.customConditions
    ).toEqual([marked]);
    expect(actions.onAddCondition).toHaveBeenCalledWith(
      'npc-1',
      expect.objectContaining({
        name: 'Marked',
        description: 'Hunted by the cult.',
      })
    );
  });
});
