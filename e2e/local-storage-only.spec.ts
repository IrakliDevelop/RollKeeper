import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const CHARACTER_RAW =
  '{"state":{"characters":[],"profile":"same-start"},"version":1}';
const DM_RAW = '{"state":{"campaigns":[{"id":"dm-untouched"}]},"version":1}';

async function seedProfile(context: BrowserContext) {
  await context.addInitScript(
    ({ characterRaw, dmRaw }) => {
      if (localStorage.getItem('rollkeeper-player-data') === null) {
        localStorage.setItem('rollkeeper-player-data', characterRaw);
        localStorage.setItem('rollkeeper-dm-data', dmRaw);
      }
    },
    { characterRaw: CHARACTER_RAW, dmRaw: DM_RAW }
  );
}

async function databaseNames(page: Page): Promise<string[]> {
  return page.evaluate(async () =>
    (await indexedDB.databases()).flatMap(item =>
      item.name ? [item.name] : []
    )
  );
}

// The player roster and DM data live in localStorage. Opening /player must
// leave both entries byte-identical and must not create the rollkeeper-local
// IndexedDB database (only the DM cloud workspace controls open it).
test('player page keeps localStorage byte-identical and opens no rollkeeper-local database', async ({
  browser,
}) => {
  const context = await browser.newContext();
  await seedProfile(context);
  const page = await context.newPage();
  await page.goto('/player');
  await expect(
    page.getByRole('heading', { name: 'Characters', exact: true })
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem('rollkeeper-player-data'))
  ).toBe(CHARACTER_RAW);
  expect(
    await page.evaluate(() => localStorage.getItem('rollkeeper-dm-data'))
  ).toBe(DM_RAW);
  expect(await databaseNames(page)).not.toContain('rollkeeper-local');

  await page.evaluate(() => {
    const raw = localStorage.getItem('rollkeeper-player-data')!;
    localStorage.setItem('rollkeeper-player-data', raw);
  });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Characters', exact: true })
  ).toBeVisible();
  expect(await databaseNames(page)).not.toContain('rollkeeper-local');
  expect(
    await page.evaluate(() => localStorage.getItem('rollkeeper-player-data'))
  ).toBe(CHARACTER_RAW);
  await context.close();
});
