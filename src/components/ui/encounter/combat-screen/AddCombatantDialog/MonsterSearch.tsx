'use client';

import React, { useRef } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import { Input } from '@/components/ui/forms/input';
import { Badge } from '@/components/ui/layout/badge';
import { stripTags } from '@/utils/parseEntriesToHtml';
import type { ProcessedMonster } from '@/types/bestiary';
import type { CampaignNPC } from '@/types/encounter';
import { matchesSavedCreatureQuery } from './savedCreatureSearch';

interface MonsterSearchProps {
  query: string;
  onQueryChange: (q: string) => void;
  results: ProcessedMonster[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  error: boolean;
  onRetry: () => void;
  onSelect: (m: ProcessedMonster) => void;
  onLoadMore: () => void;
  onRetryLoadMore: () => void;
  savedMonsters?: SavedCreatures;
}

interface SavedCreatures {
  heading?: string;
  searchLabel?: string;
  actionLabel?: string;
  creatures: CampaignNPC[];
  onAdd: (creature: CampaignNPC) => void;
}

export function MonsterSearch({
  query,
  onQueryChange,
  results,
  total,
  hasMore,
  loading,
  loadingMore,
  loadMoreError,
  error,
  onRetry,
  onSelect,
  onLoadMore,
  onRetryLoadMore,
  savedMonsters,
}: MonsterSearchProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const savedMatches = savedMonsters?.creatures.filter(creature =>
    matchesSavedCreatureQuery(creature, normalizedQuery)
  );

  return (
    <div className="space-y-3 pb-4">
      <Input
        ref={searchRef}
        value={query}
        onChange={event => onQueryChange(event.target.value)}
        placeholder="Goblin"
        aria-label={
          savedMonsters?.searchLabel ??
          (savedMonsters ? 'Search monsters' : 'Search the bestiary')
        }
        leftIcon={<Search size={16} />}
        size="sm"
      />

      {savedMonsters && savedMatches && savedMatches.length > 0 && (
        <SavedCreatureMatches options={savedMonsters} matches={savedMatches} />
      )}

      <BestiarySearchFeedback
        query={query}
        loading={loading}
        error={error}
        hasMatches={results.length > 0 || Boolean(savedMatches?.length)}
        onRetry={() => {
          onRetry();
          searchRef.current?.focus();
        }}
      />

      <div className="border-divider border-t">
        {results.map(m => {
          const mType = typeof m.type === 'string' ? m.type : m.type.type;
          return (
            <button
              type="button"
              key={m.id}
              onClick={() => onSelect(m)}
              className="hover:bg-surface-hover border-divider w-full border-b py-3 text-left pointer-coarse:min-h-11"
            >
              <div className="flex items-center justify-between">
                <span className="text-heading text-[14.5px] font-bold">
                  {stripTags(m.name)}
                </span>
                <Badge variant="neutral" size="sm">
                  CR {stripTags(m.cr)}
                </Badge>
              </div>
              <div className="text-muted mt-0.5 text-xs font-medium">
                {stripTags(m.hp)} HP · AC {stripTags(m.ac)} · {stripTags(mType)}
              </div>
            </button>
          );
        })}
      </div>

      {!loading && !error && hasMore && (
        <BestiarySearchPagination
          count={results.length}
          total={total}
          loadingMore={loadingMore}
          loadMoreError={loadMoreError}
          onLoadMore={onLoadMore}
          onRetryLoadMore={onRetryLoadMore}
        />
      )}
    </div>
  );
}

function BestiarySearchPagination({
  count,
  total,
  loadingMore,
  loadMoreError,
  onLoadMore,
  onRetryLoadMore,
}: Pick<
  MonsterSearchProps,
  'total' | 'loadingMore' | 'loadMoreError' | 'onLoadMore' | 'onRetryLoadMore'
> & { count: number }) {
  return (
    <div className="flex flex-col items-center gap-1 pt-1">
      <p className="text-muted text-xs font-medium">
        Showing {count} of {total}
      </p>
      {loadMoreError && (
        <p role="alert" className="text-body text-sm">
          More creatures didn&apos;t load.
        </p>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={loadMoreError ? onRetryLoadMore : onLoadMore}
        disabled={loadingMore}
      >
        {loadingMore
          ? 'Loading…'
          : loadMoreError
            ? 'Retry load more'
            : 'Load more'}
      </Button>
    </div>
  );
}

function SavedCreatureMatches({
  options,
  matches,
}: {
  options: SavedCreatures;
  matches: CampaignNPC[];
}) {
  return (
    <div>
      <h3 className="text-heading text-sm font-bold">
        {options.heading ?? 'Saved custom monsters'}
      </h3>
      <div className="divide-divider divide-y">
        {matches.map(creature => (
          <Button
            key={creature.id}
            type="button"
            variant="ghost"
            fullWidth
            className="justify-between px-0 text-left"
            onClick={() => options.onAdd(creature)}
            aria-label={`${options.actionLabel ?? 'Add'} ${creature.name}`}
          >
            <span className="truncate">{creature.name}</span>
            <span className="text-muted shrink-0 text-xs">
              {creature.maxHp} HP · AC {creature.armorClass}
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}

function BestiarySearchFeedback({
  query,
  loading,
  error,
  hasMatches,
  onRetry,
}: {
  query: string;
  loading: boolean;
  error: boolean;
  hasMatches: boolean;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <p role="status" className="text-muted py-8 text-center text-sm">
        Searching…
      </p>
    );
  }

  if (error) {
    return (
      <div role="alert" className="py-6 text-center">
        <p className="text-body text-sm">Bestiary didn&apos;t load.</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          className="mt-2"
        >
          Retry search
        </Button>
      </div>
    );
  }

  if (hasMatches || query.trim().length < 2) return null;

  return (
    <p role="status" className="text-muted py-8 text-center text-sm">
      No creatures match &ldquo;{query}&rdquo;.
    </p>
  );
}
