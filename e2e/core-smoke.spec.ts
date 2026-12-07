import { expect, test, type Page } from '@playwright/test';

import { waitForEncounterStore, waitForStoresReady } from './helpers';

// Core smoke: walks the main player and DM flows through the visible UI.
// It is the regression tripwire to run first after a refactor, so it asserts
// only what a user sees (HP numbers, slot counts, modifiers, turn order) and
// needs nothing beyond the default config's dev server (no Redis, relay or
// Supabase).

// The dev server compiles a route on its first hit. Only the first wait on
// each newly visited route gets this allowance; everything else keeps the
// default expect timeout.
const COLD_ROUTE = { timeout: 60_000 };

const CHARACTER = 'Smoke Wizard';
const WEAPON = 'Smoke Dagger';

/** The banner's save indicator once the debounced auto-save has written the
 * sheet back: "All changes saved" on the localStorage path, "Saved on this
 * device" on the IndexedDB cutover path. */
function savedIndicator(page: Page) {
  return page
    .getByRole('banner')
    .getByText(/^(All changes saved|Saved on this device)$/);
}

async function openTab(page: Page, name: string) {
  const tab = page.getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

test('player: create a wizard, play a round, rest, and keep it after reload', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const hud = {
    hp: (current: number, max: number) =>
      page.getByRole('button', {
        name: new RegExp(`^Hit points ${current} of ${max},`),
      }),
    spellSaveDc: (dc: number) =>
      page.getByRole('button', { name: `${dc} Spell save DC`, exact: true }),
  };
  const slotGroup = (available: number, max: number) =>
    page.getByRole('group', {
      name: `${available} of ${max} level 1 slots available`,
    });

  await test.step('1. create a wizard', async () => {
    await page.goto('/player/characters/new');
    await page.getByRole('textbox', { name: 'Character name' }).fill(CHARACTER);
    await page.getByRole('combobox', { name: 'Class' }).click();
    await page.getByRole('option', { name: /^Wizard/ }).click();
    await expect(page.getByRole('combobox', { name: 'Class' })).toHaveText(
      /Wizard/
    );
    await page.getByRole('button', { name: 'Create character' }).click();

    await expect(page).toHaveURL(/\/player\/characters\/(?!new$)[^/]+$/, {
      timeout: 60_000,
    });
    await expect(
      page.getByRole('heading', { level: 1, name: CHARACTER })
    ).toBeVisible(COLD_ROUTE);
    await waitForStoresReady(page);
    await expect(page.getByText('Human Wizard 1 • Level 1')).toBeVisible();
    // Level 1 wizard: d6 hit die, Constitution 10.
    await expect(hud.hp(6, 6)).toBeVisible();
  });

  await test.step('2. raise Intelligence and see its modifier follow', async () => {
    await openTab(page, 'Stats');
    await expect(
      page.getByRole('img', { name: 'Intelligence: modifier +0, score 10' })
    ).toBeVisible();
    await expect(hud.spellSaveDc(10)).toBeVisible();

    const editSwitch = page.getByRole('switch', { name: 'Edit sheet' });
    await editSwitch.click();
    await expect(editSwitch).toBeChecked();
    await page
      .getByRole('button', { name: 'Intelligence: modifier +0, score 10' })
      .click();
    const scoreDialog = page.getByRole('dialog', {
      name: 'Intelligence score',
    });
    await scoreDialog
      .getByRole('textbox', { name: 'Intelligence score' })
      .fill('16');
    await expect(scoreDialog.getByText('Modifier +3')).toBeVisible();
    await scoreDialog.getByRole('button', { name: 'Save' }).click();
    await expect(scoreDialog).toBeHidden();
    await editSwitch.click();
    await expect(editSwitch).not.toBeChecked();

    await expect(
      page.getByRole('img', { name: 'Intelligence: modifier +3, score 16' })
    ).toBeVisible();
    // Spell save DC is 8 + proficiency (2) + Intelligence modifier.
    await expect(hud.spellSaveDc(13)).toBeVisible();
  });

  await test.step('3. take damage, then heal', async () => {
    await openTab(page, 'Combat');
    const hitPoints = page.getByRole('region', {
      name: 'Hit points',
      exact: true,
    });
    const amount = hitPoints.getByRole('textbox', { name: 'HP amount' });
    const current = hitPoints.getByRole('textbox', { name: 'Current HP' });
    await expect(current).toHaveValue('6');

    await amount.fill('4');
    await hitPoints
      .getByRole('button', { name: 'Damage', exact: true })
      .click();
    await expect(current).toHaveValue('2');
    await expect(hud.hp(2, 6)).toBeVisible();

    await amount.fill('1');
    await hitPoints.getByRole('button', { name: 'Heal', exact: true }).click();
    await expect(current).toHaveValue('3');
    await expect(hud.hp(3, 6)).toBeVisible();
  });

  await test.step('4. spend a level 1 spell slot', async () => {
    await openTab(page, 'Actions');
    const slots = page.getByRole('region', {
      name: 'Spell slots',
      exact: true,
    });
    const toggle = slots.getByRole('button', { name: 'Spell slots' });
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
      await toggle.click();
    }
    await expect(slotGroup(2, 2)).toBeVisible();
    await slots
      .getByRole('button', { name: 'Spend a level 1 slot' })
      .first()
      .click();
    await expect(slotGroup(1, 2)).toBeVisible();
  });

  await test.step('5. long rest restores HP and the slot', async () => {
    await page.getByRole('button', { name: 'Take a long rest' }).click();
    const restDialog = page.getByRole('dialog', { name: 'Long rest' });
    await restDialog.getByRole('button', { name: 'Take a long rest' }).click();
    await expect(restDialog).toBeHidden();
    await expect(hud.hp(6, 6)).toBeVisible();
    await expect(slotGroup(2, 2)).toBeVisible();
  });

  await test.step('6. add a weapon to the inventory', async () => {
    await openTab(page, 'Inventory');
    const weapons = page.getByRole('region', { name: 'Weapons', exact: true });
    await weapons.getByRole('button', { name: 'Add weapon' }).click();
    const weaponDialog = page.getByRole('dialog', { name: 'Add weapon' });
    // The field's accessible name includes its required marker.
    await weaponDialog.getByRole('textbox', { name: /^Name/ }).fill(WEAPON);
    await weaponDialog.getByRole('button', { name: 'Add weapon' }).click();
    await expect(weaponDialog).toBeHidden();
    await expect(weapons.getByText(WEAPON, { exact: true })).toBeVisible();
  });

  await test.step('7. reload and find the name, score and weapon kept', async () => {
    // Every edit above flips the indicator to "Changes pending" in the same
    // render that shows it, so this waits for the last auto-save to land.
    await expect(savedIndicator(page)).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: CHARACTER })
    ).toBeVisible();
    await waitForStoresReady(page);

    await openTab(page, 'Stats');
    await expect(
      page.getByRole('img', { name: 'Intelligence: modifier +3, score 16' })
    ).toBeVisible();
    await expect(hud.spellSaveDc(13)).toBeVisible();

    await openTab(page, 'Inventory');
    await expect(
      page
        .getByRole('region', { name: 'Weapons', exact: true })
        .getByText(WEAPON, { exact: true })
    ).toBeVisible();
  });
});

test('dm: build an encounter from the bestiary and advance a turn', async ({
  page,
}) => {
  test.setTimeout(180_000);

  // Encounters are campaign-scoped, but the encounters route renders for any
  // campaign code from the local encounter store, so no campaign (and no
  // Redis) is needed. Same approach as add-combatant-search.spec.ts.
  const ENCOUNTER = 'Smoke Ambush';
  const turnOf = (name: string) =>
    page.getByText(`${name}'s turn`, { exact: true });

  await test.step('8a. create an encounter', async () => {
    await page.goto('/dm/campaign/E2E01/encounters');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Encounters' })
    ).toBeVisible(COLD_ROUTE);
    await waitForEncounterStore(page);

    await page.getByRole('button', { name: 'Create encounter' }).click();
    await page.getByRole('textbox', { name: 'Encounter name' }).fill(ENCOUNTER);
    await page.getByRole('button', { name: 'Create encounter' }).click();
    await page.getByRole('link', { name: `Open ${ENCOUNTER}` }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: ENCOUNTER })
    ).toBeVisible(COLD_ROUTE);
  });

  await test.step('8b. add a goblin from the bestiary', async () => {
    // Warm the search route so the dialog's first query is not a cold compile.
    const warm = await page.request.get('/api/bestiary/search?q=goblin');
    expect(warm.ok()).toBeTruthy();

    await page.getByRole('button', { name: 'Add combatant' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add combatant' });
    await dialog
      .getByRole('textbox', { name: 'Search the bestiary' })
      .fill('goblin');
    await dialog.getByText('Goblin', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Add Goblin' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'Goblin details' })
    ).toBeVisible();
  });

  await test.step('8c. add a one-off combatant', async () => {
    await page.getByRole('button', { name: 'Add combatant' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add combatant' });
    await dialog.getByRole('tab', { name: 'Custom', exact: true }).click();
    await dialog
      .getByRole('textbox', { name: 'Name', exact: true })
      .fill('Sentry');
    await dialog.getByRole('button', { name: 'Add NPC' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'Sentry details' })
    ).toBeVisible();
  });

  await test.step('8d. start combat and advance the turn', async () => {
    // Fixed initiative so the turn order does not depend on a dice roll.
    for (const [name, initiative] of [
      ['Goblin', '15'],
      ['Sentry', '5'],
    ] as const) {
      const field = page.getByRole('textbox', { name: `${name} initiative` });
      await field.fill(initiative);
      await field.press('Tab');
      await expect(field).toHaveValue(initiative);
    }

    await page.getByRole('button', { name: 'Start combat' }).click();
    await expect(page.getByText('Round 1', { exact: true })).toBeVisible();
    await expect(turnOf('Goblin')).toBeVisible();

    await page.getByRole('button', { name: 'Next turn' }).click();
    await expect(turnOf('Sentry')).toBeVisible();
    await expect(turnOf('Goblin')).toBeHidden();

    await page.getByRole('button', { name: 'Next turn' }).click();
    await expect(page.getByText('Round 2', { exact: true })).toBeVisible();
    await expect(turnOf('Goblin')).toBeVisible();
  });
});
