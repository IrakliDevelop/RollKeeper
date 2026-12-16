'use client';

import Link from 'next/link';
import * as Popover from '@radix-ui/react-popover';
import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/forms/button';
import { OVERLAY_SURFACE } from '@/components/ui/primitives/variants';
import { useBattleMapStore } from '@/store/battleMapStore';

interface BattleMapSwitcherProps {
  campaignCode: string;
  battleMapId: string;
}

export function BattleMapSwitcher({
  campaignCode,
  battleMapId,
}: BattleMapSwitcherProps) {
  const maps = useBattleMapStore(state => state.battleMaps[campaignCode]);
  const libraryHref = `/dm/campaign/${campaignCode}/battlemaps`;

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          variant="secondary"
          size="sm"
          rightIcon={<ChevronDown size={14} />}
        >
          Maps
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="Maps"
          align="start"
          sideOffset={8}
          className={`${OVERLAY_SURFACE} z-[60] w-72 max-w-[95vw] p-2`}
        >
          <ul className="max-h-60 overflow-y-auto">
            {Object.values(maps ?? {}).map(map => (
              <li key={map.id}>
                <Popover.Close asChild>
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-auto w-full justify-start gap-2 py-1.5"
                  >
                    <Link
                      href={`${libraryHref}/${map.id}`}
                      aria-current={map.id === battleMapId ? 'page' : undefined}
                    >
                      {map.mapImageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={map.mapImageUrl}
                          className="h-9 w-12 shrink-0 rounded-sm object-cover"
                          alt=""
                          loading="lazy"
                        />
                      )}
                      <span className="truncate">{map.name}</span>
                    </Link>
                  </Button>
                </Popover.Close>
              </li>
            ))}
          </ul>
          <div className="border-divider border-t pt-1">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="w-full justify-start"
            >
              <Link href={libraryHref}>All maps</Link>
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
