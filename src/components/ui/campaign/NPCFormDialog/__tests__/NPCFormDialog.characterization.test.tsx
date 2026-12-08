// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NPCFormDialog } from '@/components/ui/campaign/NPCFormDialog';
import { useEncounterStore } from '@/store/encounterStore';
import { DEFAULT_COMBAT_CONFIG } from '@/types/encounter';
import type { CampaignNPC } from '@/types/encounter';
import {
  CASTER_NPC,
  GOBLIN,
  KI,
  QUICK_NPC_BARE,
  QUICK_NPC_WITH_SCORES,
  STAT_BLOCK_NPC,
  withoutMeta,
} from './npcFormFixtures';

const emptyData = {
  items: [],
  loading: false,
  error: null,
  getItemById: () => undefined,
  getItemByName: () => undefined,
};
vi.mock('@/hooks/useItemsData', () => ({ useItemsData: () => emptyData }));
vi.mock('@/hooks/useMagicItemsData', () => ({
  useMagicItemsData: () => emptyData,
}));
vi.mock('@/hooks/useSpellsData', () => ({
  useSpellsData: () => ({
    spells: [],
    loading: false,
    error: null,
    searchResults: () => [],
    getSpellById: () => undefined,
    getSpellByName: () => undefined,
  }),
}));
vi.mock('@/hooks/useOfficialConditions', () => ({
  useOfficialConditions: () => ({ conditions: [], loading: false }),
}));

beforeEach(() => {
  useEncounterStore.setState({ combatConfig: { ...DEFAULT_COMBAT_CONFIG } });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderDialog(editingNpc?: CampaignNPC) {
  const onSave = vi.fn();
  render(
    <NPCFormDialog
      open
      onOpenChange={vi.fn()}
      onSave={onSave}
      editingNpc={editingNpc}
    />
  );
  return onSave;
}

function savedPayload(onSave: ReturnType<typeof vi.fn>) {
  expect(onSave).toHaveBeenCalledTimes(1);
  return onSave.mock.calls[0][0];
}

describe('NPCFormDialog payloads', () => {
  it('blank create saves the default payload', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog();
    await user.type(screen.getByPlaceholderText('Brenn Ironhand'), 'Brenn');
    await user.click(screen.getByRole('button', { name: 'Create NPC' }));
    expect(savedPayload(onSave)).toMatchSnapshot();
  });

  it('bestiary import saves the imported stat block', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response(JSON.stringify({ monsters: [GOBLIN] }))
    );
    const user = userEvent.setup();
    const onSave = renderDialog();
    await user.type(
      screen.getByRole('textbox', { name: 'Search the bestiary' }),
      'gob'
    );
    await user.click(await screen.findByRole('button', { name: /Goblin/ }));
    await user.click(screen.getByRole('button', { name: 'Create NPC' }));
    const payload = savedPayload(onSave);
    expect(payload).toMatchSnapshot();
    expect(payload.passivePerception).toBe(9);
    expect(payload.monsterStatBlock.passivePerception).toBe(9);
    expect(payload.bestiarySourceId).toBe('mon-goblin');
    expect(payload.hitDice).toEqual({ max: 2, current: 2, dieType: 'd6' });
    expect(payload.initiativeModifier).toBe(2);
    expect(payload.proficiencyBonus).toBe(2);
  });

  it('edit with a stat block saves it unchanged', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog(STAT_BLOCK_NPC);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(savedPayload(onSave)).toEqual(withoutMeta(STAT_BLOCK_NPC));
  });

  it('edit with spellcasting keeps slot overrides and slots used', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog(CASTER_NPC);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(savedPayload(onSave)).toEqual(withoutMeta(CASTER_NPC));
  });

  it('deleting a resource strips its costs', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog(STAT_BLOCK_NPC);
    await user.click(screen.getByRole('tab', { name: 'Stat block' }));
    await user.click(
      screen.getByRole('button', { name: 'Delete resource Ki' })
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const payload = savedPayload(onSave);
    expect(payload.resources).toBeUndefined();
    expect(payload.monsterStatBlock.actions[0].resourceCost).toBeUndefined();
  });

  it('a bestiary-linked NPC with default fields still saves a stat block', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog({
      ...QUICK_NPC_BARE,
      bestiarySourceId: 'mon-goblin',
    });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const payload = savedPayload(onSave);
    expect(payload.monsterStatBlock).toBeDefined();
    expect(payload.monsterStatBlock.str).toBe(10);
  });
});

type User = ReturnType<typeof userEvent.setup>;

// Paste rather than type: each keystroke re-renders the whole dialog, and
// typing every field key by key made these the slowest tests in the suite.
async function fillField(user: User, field: HTMLElement, text: string) {
  await user.clear(field);
  await user.paste(text);
}

async function fillLabel(user: User, label: string, text: string) {
  await fillField(user, screen.getByLabelText(label), text);
}

async function pickOption(trigger: HTMLElement, option: string | RegExp) {
  await userEvent.setup().click(trigger);
  await waitFor(() => {
    fireEvent.click(screen.getByRole('option', { name: option }));
  });
}

/** Resource and inventory ids are random on create; swap them for stable ones. */
function withStableIds<T extends { resources?: unknown; inventory?: unknown }>(
  payload: T
): T {
  const copy = structuredClone(payload) as {
    resources?: Array<{ id: string }>;
    inventory?: Array<{ id: string }>;
  };
  copy.resources?.forEach((r, i) => (r.id = `res-${i}`));
  copy.inventory?.forEach((item, i) => (item.id = `inv-${i}`));
  return copy as T;
}

describe('NPCFormDialog field wiring', () => {
  it('create with every field filled saves each value in its own key', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog();

    // Basic tab.
    await fillField(
      user,
      screen.getByPlaceholderText('Brenn Ironhand'),
      'Brenn Voss'
    );
    await fillLabel(user, 'Description', 'Gruff caravan guard');
    await fillLabel(user, 'Group', 'Caravan Guard');
    await user.type(screen.getByPlaceholderText('merchant'), 'ally{Enter}');
    await pickOption(screen.getByRole('combobox', { name: 'Size' }), 'Large');
    await pickOption(screen.getByRole('combobox', { name: 'Type' }), 'Beast');
    await fillLabel(user, 'Alignment', 'Chaotic Neutral');
    await fillLabel(user, 'AC', '17 (chain mail)');
    await fillLabel(user, 'HP', '41');
    await fillLabel(user, 'HP formula', '5d8+10');
    await fillLabel(user, 'Temporary HP', '6');
    await fillLabel(user, 'Temporary AC bonus', '2 (shield)');
    await fillLabel(user, 'Speed', '35 ft., climb 20 ft.');
    await fillLabel(user, 'Initiative modifier', '7');
    await fillLabel(user, 'XP', '450');

    // Stat Block tab.
    await user.click(screen.getByRole('tab', { name: 'Stat block' }));
    const scoreInputs = within(
      screen.getByRole('region', { name: 'Ability scores' })
    ).getAllByRole('textbox');
    const scores = ['11', '12', '13', '14', '15', '16'];
    for (const [i, score] of scores.entries()) {
      await fillField(user, scoreInputs[i], score);
    }
    await fillLabel(user, 'Saving throws', 'Dex +4, Wis +2');
    await fillLabel(user, 'Skills', 'Perception +4');
    await fillLabel(user, 'Resistances', 'fire, cold');
    await fillLabel(user, 'Immunities', 'poison');
    await fillLabel(user, 'Vulnerabilities', 'radiant');
    await fillLabel(user, 'Condition immunities', 'poisoned, charmed');
    await fillLabel(user, 'Senses', 'Darkvision 60 ft.');
    await fillLabel(user, 'Languages', 'Common, Sylvan');
    await fillLabel(user, 'CR', '3');
    await fillLabel(user, 'Proficiency bonus', '5');
    await fillLabel(user, 'Hit dice total', '6');
    await pickOption(screen.getByRole('combobox', { name: 'Hit die' }), 'd10');
    await fillLabel(user, 'Hit dice remaining', '4');
    await fillLabel(user, 'Passive Perception', '17');
    await fillLabel(user, 'Passive Insight', '18');
    await fillLabel(user, 'Passive Investigation', '19');

    await user.click(screen.getByRole('button', { name: 'Create NPC' }));
    const payload = savedPayload(onSave);
    expect(payload).toMatchSnapshot();

    expect(payload.name).toBe('Brenn Voss');
    expect(payload.description).toBe('Gruff caravan guard');
    expect(payload.group).toBe('Caravan Guard');
    expect(payload.tags).toEqual(['ally']);
    expect(payload.armorClass).toBe('17 (chain mail)');
    expect(payload.maxHp).toBe(41);
    expect(payload.tempHp).toBe(6);
    expect(payload.tempAc).toBe('2 (shield)');
    expect(payload.speed).toBe('35 ft., climb 20 ft.');
    expect(payload.xp).toBe(450);
    expect(payload.initiativeModifier).toBe(7);
    expect(payload.proficiencyBonus).toBe(5);
    expect(payload.hitDice).toEqual({ max: 6, current: 4, dieType: 'd10' });
    expect(payload.passivePerception).toBe(17);
    expect(payload.passiveInsight).toBe(18);
    expect(payload.passiveInvestigation).toBe(19);
    const sb = payload.monsterStatBlock;
    expect(sb.size).toBe('Large');
    expect(sb.type).toBe('Beast');
    expect(sb.alignment).toBe('Chaotic Neutral');
    expect(sb.hpFormula).toBe('5d8+10');
    expect([sb.str, sb.dex, sb.con, sb.int, sb.wis, sb.cha]).toEqual([
      11, 12, 13, 14, 15, 16,
    ]);
    expect(sb.saves).toBe('Dex +4, Wis +2');
    expect(sb.skills).toBe('Perception +4');
    expect(sb.resistances).toBe('fire, cold');
    expect(sb.immunities).toBe('poison');
    expect(sb.vulnerabilities).toBe('radiant');
    expect(sb.conditionImmunities).toEqual(['poisoned', 'charmed']);
    expect(sb.senses).toBe('Darkvision 60 ft.');
    expect(sb.languages).toBe('Common, Sylvan');
    expect(sb.cr).toBe('3');
    expect(sb.speed).toBe('35 ft., climb 20 ft.');
    expect(sb.passivePerception).toBe(17);
  }, 20_000);

  it('create with list entries saves them', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog();
    await fillField(
      user,
      screen.getByPlaceholderText('Brenn Ironhand'),
      'Sister Vale'
    );

    // Stat Block tab: one custom resource, one trait, one action.
    await user.click(screen.getByRole('tab', { name: 'Stat block' }));
    await pickOption(
      screen.getByRole('combobox', { name: 'Add resource…' }),
      'Custom resource…'
    );
    await fillField(
      user,
      screen.getByRole('textbox', { name: 'Resource name' }),
      'Channel Divinity'
    );
    await fillField(
      user,
      screen.getByRole('textbox', { name: 'Resource max uses' }),
      '2'
    );
    const regionFor = (heading: string) =>
      within(screen.getByRole('region', { name: heading }));
    const addEntry = async (
      heading: string,
      addLabel: string,
      name: string
    ) => {
      // One region lookup per entry: each one scans every region in the dialog.
      const region = regionFor(heading);
      await user.click(region.getByRole('button', { name: addLabel }));
      await fillField(
        user,
        region.getByRole('textbox', { name: 'Name' }),
        name
      );
    };
    await addEntry('Traits', 'Add trait', 'Keen Smell');
    await addEntry('Actions', 'Add action', 'Mace Strike');
    await addEntry('Bonus actions', 'Add bonus action', 'Healing Word');
    await addEntry('Reactions', 'Add reaction', 'Parry');
    await addEntry('Lair actions', 'Add lair action', 'Tremor');
    await fillField(
      user,
      regionFor('Traits').getByRole('textbox', { name: 'Uses per day' }),
      '2'
    );
    await fillField(
      user,
      regionFor('Actions').getByRole('textbox', { name: 'Uses per day' }),
      '3'
    );

    // Inventory tab: one manual item.
    await user.click(screen.getByRole('tab', { name: /Inventory/ }));
    await user.click(screen.getByRole('button', { name: 'Add custom item' }));
    await fillField(
      user,
      screen.getByRole('textbox', { name: 'Item name' }),
      'Hemp rope'
    );
    await fillField(
      user,
      screen.getByRole('textbox', { name: 'Quantity: Hemp rope' }),
      '5'
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Equipped: Hemp rope' })
    );

    // Spells tab: caster level, both overrides and one slot override.
    await user.click(screen.getByRole('tab', { name: /Spells/ }));
    await user.click(screen.getByRole('switch', { name: 'Spellcasting' }));
    await fillField(user, screen.getByLabelText('Caster level'), '5');
    await fillField(user, screen.getByLabelText('Spell attack bonus'), '9');
    await fillField(user, screen.getByLabelText('Spell save DC'), '15');
    await pickOption(
      screen.getByRole('combobox', { name: 'Spellcasting ability' }),
      'Wisdom'
    );
    await fillField(user, screen.getByLabelText('Level 1 slots'), '2');

    await user.click(screen.getByRole('button', { name: 'Create NPC' }));
    const payload = savedPayload(onSave);
    expect(withStableIds(payload)).toMatchSnapshot();

    expect(payload.resources).toHaveLength(1);
    expect(payload.resources[0].maxUses).toBe(2);
    expect(payload.monsterStatBlock.traits[0].uses).toBe(2);
    expect(payload.monsterStatBlock.actions[0].uses).toBe(3);
    const entryNames = (list: Array<{ name: string }>) =>
      list.map(entry => entry.name);
    expect(entryNames(payload.monsterStatBlock.bonusActions)).toEqual([
      'Healing Word',
    ]);
    expect(entryNames(payload.monsterStatBlock.reactions)).toEqual(['Parry']);
    expect(entryNames(payload.monsterStatBlock.lairActions)).toEqual([
      'Tremor',
    ]);
    expect(payload.inventory[0]).toMatchObject({
      name: 'Hemp rope',
      quantity: 5,
      equipped: true,
    });
    expect(payload.spellcasting).toMatchObject({
      casterLevel: 5,
      ability: 'wisdom',
      spellAttackBonus: 9,
      spellSaveDC: 15,
      slotOverrides: { 1: 2 },
    });
  }, 20_000);
});

describe('V195: editing an NPC without a stat block', () => {
  // V195: an NPC without a stat block keeps its resources, hit dice,
  // proficiency bonus and passives on save.
  it('keeps resources, hit dice, proficiency and passives when it has ability scores', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog(QUICK_NPC_WITH_SCORES);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const payload = savedPayload(onSave);
    expect(payload.resources).toEqual([KI]);
    expect(payload.hitDice).toEqual({ max: 3, current: 2, dieType: 'd8' });
    expect(payload.proficiencyBonus).toBe(3);
    expect(payload.passivePerception).toBe(14);
    expect(payload.passiveInsight).toBe(10);
    expect(payload.passiveInvestigation).toBe(10);
    expect(payload.monsterStatBlock.wis).toBe(16);
    expect(payload.initiativeModifier).toBe(2);
  });

  it('keeps them when it has neither ability scores nor a stat block', async () => {
    const user = userEvent.setup();
    const onSave = renderDialog(QUICK_NPC_BARE);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const payload = savedPayload(onSave);
    expect(payload.resources).toEqual([KI]);
    expect(payload.hitDice).toEqual({ max: 3, current: 2, dieType: 'd8' });
    expect(payload.proficiencyBonus).toBe(3);
    expect(payload.passivePerception).toBe(14);
    expect(payload.passiveInsight).toBe(10);
    expect(payload.passiveInvestigation).toBe(10);
    expect(payload.monsterStatBlock.wis).toBe(10);
    expect(payload.initiativeModifier).toBe(0);
  });
});
