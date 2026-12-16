'use client';

import { Monitor } from 'lucide-react';

import { Button } from '@/components/ui/forms/button';
import { Tooltip } from '@/components/ui/primitives/Tooltip';
import { LiveSyncChip } from '@/components/ui/campaign/location-map/LiveSyncChip';
import { SegmentedGroup } from '@/components/ui/campaign/location-map/ToolOptionControls';
import { openTvDisplay } from '@/lib/openTvDisplay';

import { BattleMapSwitcher } from './BattleMapSwitcher';
import { MapPresentationControls } from './MapPresentationControls';

import type { BattleMapConnectionStatus } from '@/lib/battlemapSync';

export type DmVttMode = 'setup' | 'play';
export type DmVttGridMode = 'hex' | 'square' | 'off';

interface DmVttTopBarProps {
  campaignCode: string;
  battleMapId: string;
  dmId: string;
  mapName: string;
  status: BattleMapConnectionStatus;
  gridMode: DmVttGridMode;
  onSetGridMode: (mode: DmVttGridMode) => void;
  mode: DmVttMode;
  onModeChange: (mode: DmVttMode) => void;
}

const GRID_OPTIONS: readonly { value: DmVttGridMode; label: string }[] = [
  { value: 'hex', label: 'Hex' },
  { value: 'square', label: 'Square' },
  { value: 'off', label: 'Off' },
];

export function DmVttTopBar({
  campaignCode,
  battleMapId,
  dmId,
  mapName,
  status,
  gridMode,
  onSetGridMode,
  mode,
  onModeChange,
}: DmVttTopBarProps) {
  return (
    <div className="scrollbar-thin flex min-h-[52px] min-w-0 items-center justify-start gap-2 overflow-x-auto overscroll-x-contain px-2 py-1 sm:gap-3 sm:px-3">
      <div className="shrink-0">
        <BattleMapSwitcher
          campaignCode={campaignCode}
          battleMapId={battleMapId}
        />
      </div>
      <span className="type-ui text-heading min-w-[5rem] flex-1 truncate sm:max-w-[160px] sm:flex-none">
        {mapName}
      </span>
      <MapPresentationControls
        key={`${campaignCode}/${battleMapId}`}
        campaignCode={campaignCode}
        battleMapId={battleMapId}
        dmId={dmId}
        mapName={mapName}
        status={status}
      />
      <div className="shrink-0">
        <SegmentedGroup
          label="Grid type"
          size="sm"
          options={GRID_OPTIONS}
          value={gridMode}
          onChange={onSetGridMode}
        />
      </div>
      <Tooltip content="Open TV display">
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Monitor size={16} />}
          onClick={() => openTvDisplay(campaignCode, battleMapId, dmId)}
          className="shrink-0 px-2 lg:px-3"
          aria-label="Open TV display"
        >
          <span className="hidden lg:inline">Open TV display</span>
        </Button>
      </Tooltip>
      {status !== 'live' && (
        <div className="shrink-0">
          <LiveSyncChip status={status} />
        </div>
      )}
      <Button
        variant="secondary"
        size="sm"
        className="shrink-0"
        onClick={() => onModeChange(mode === 'play' ? 'setup' : 'play')}
      >
        {mode === 'play' ? 'Edit map' : 'Return to map'}
      </Button>
    </div>
  );
}
