'use client';

import { useEffect, useState } from 'react';

import { confirmDialog } from '@/components/ui/feedback/confirm-dialog';
import { Button } from '@/components/ui/forms/button';
import { Section } from '@/components/ui/layout/section';
import {
  applySeedEntries,
  listRollKeeperDataKeys,
} from '@/dev/seed/applyEntries';
import type { SeedBundle } from '@/dev/seed/bundle';

interface SeedLoaderProps {
  campaignCode: string;
  seedVersion: number;
  summary: SeedBundle['summary'];
  links: SeedBundle['links'];
  loaded: boolean;
}

const SUMMARY_ROWS: Array<[keyof SeedBundle['summary'], string]> = [
  ['characters', 'Characters'],
  ['npcs', 'NPCs and monsters'],
  ['encounters', 'Encounters'],
  ['battleMaps', 'Battle maps'],
  ['locations', 'Locations'],
];

const LINK_ROWS: Array<[keyof SeedBundle['links'], string]> = [
  ['campaign', 'DM campaign'],
  ['encounters', 'Encounters'],
  ['battleMap', 'Saltreed Bridge battle map'],
  ['roster', 'Player characters'],
  ['character', "Sereth Vael's sheet"],
];

async function requestSeed(): Promise<Record<string, string>> {
  const res = await fetch('/api/dev/seed', {
    method: 'POST',
    headers: { 'x-rollkeeper-csrf': '1' },
  });
  const body = (await res.json().catch(() => null)) as {
    entries?: Record<string, string>;
    error?: string;
  } | null;
  if (!res.ok || !body?.entries) {
    throw new Error(body?.error ?? `The seed request returned ${res.status}.`);
  }
  return body.entries;
}

export function SeedLoader({
  campaignCode,
  seedVersion,
  summary,
  links,
  loaded,
}: SeedLoaderProps) {
  const [existingKeys, setExistingKeys] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setExistingKeys(listRollKeeperDataKeys(window.localStorage).length);
  }, []);

  const handleLoad = async () => {
    const count = listRollKeeperDataKeys(window.localStorage).length;
    if (count > 0) {
      const confirmed = await confirmDialog({
        title: "Replace this site's RollKeeper data?",
        message: `${count === 1 ? '1 saved entry on this site is' : `${count} saved entries on this site are`} removed and replaced with seed version ${seedVersion}. Reload any other open tab of this site afterwards.`,
        confirmLabel: 'Replace with seed data',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    setBusy(true);
    setError(null);
    try {
      const entries = await requestSeed();
      applySeedEntries(window.localStorage, entries);
      // A full load, so every store hydrates from the new values.
      window.location.replace('/dev/seed?loaded=1');
    } catch (err) {
      setError(
        `${err instanceof Error && err.message ? err.message : "Couldn't load the seed."} Check that Redis is running; npm run dev:seeded starts it.`
      );
      setBusy(false);
    }
  };

  return (
    <main className="bg-surface min-h-screen px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-8">
        <header className="space-y-2">
          <h1 className="type-heading text-heading">Load seed data</h1>
          <p className="type-body text-body">
            Fills this site&apos;s browser storage with the seed campaign{' '}
            {campaignCode}: the DM campaign, its party, NPCs, encounters and
            maps. The campaign&apos;s Redis record is reset at the same time.
          </p>
        </header>

        {loaded && (
          <Section heading="Seed loaded" level={2}>
            <p className="type-body text-body">
              Open a page below. Each link loads the page fresh.
            </p>
            <ul className="divide-divider mt-3 divide-y">
              {LINK_ROWS.map(([key, label]) => (
                <li key={key} className="py-2">
                  <Button asChild variant="link">
                    <a href={links[key]}>{label}</a>
                  </Button>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section heading="What loads" level={2}>
          <dl className="divide-divider divide-y">
            {SUMMARY_ROWS.map(([key, label]) => (
              <div key={key} className="grid gap-1 py-2 sm:grid-cols-3">
                <dt className="type-ui text-muted">{label}</dt>
                <dd className="type-body text-body sm:col-span-2">
                  {summary[key].join(', ')}
                </dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section heading="This browser" level={2}>
          <p className="type-body text-body">
            {existingKeys === null
              ? 'Checking saved data…'
              : existingKeys === 0
                ? 'No RollKeeper data on this site yet.'
                : `${existingKeys === 1 ? '1 saved RollKeeper entry on this site' : `${existingKeys} saved RollKeeper entries on this site`} will be replaced. Theme and display settings stay.`}
          </p>
          {error && (
            <p role="alert" className="type-body text-blood-text mt-3">
              {error}
            </p>
          )}
          <Button
            variant="primary"
            className="mt-4"
            loading={busy}
            onClick={handleLoad}
          >
            Load seed data
          </Button>
        </Section>
      </div>
    </main>
  );
}
