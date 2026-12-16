import { useEffect, useRef, useState } from 'react';

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/feedback/dialog';
import { Button } from '@/components/ui/forms/button';

import { MapCreaturePicker } from './MapCreaturePicker';
import { PlacementBanner } from './PlacementBanner';
import { useMapCastClick } from './useMapCastClick';
import { placeMapCreature, placeMapParty } from './mapCastPlacement';

import type { Viewport } from '@fieldnotes/core';
import type { CampaignPlayerData } from '@/types/campaign';
import type { EncounterEntity } from '@/types/encounter';

interface MapCastControlsProps {
  campaignCode: string;
  battleMapId: string;
  dmId: string;
  viewport: Viewport | null;
}

export function MapCastControls({
  campaignCode,
  battleMapId,
  viewport,
}: MapCastControlsProps) {
  const [open, setOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  const cast = useMapCastClick(viewport);

  useEffect(
    () => () => request.current?.abort(),
    [campaignCode, battleMapId, viewport]
  );

  const handlePlaceParty = async () => {
    if (!viewport || request.current) return;
    cast.cancel();
    const controller = new AbortController();
    request.current = controller;
    setPlacing(true);
    setMessage('');
    try {
      const response = await fetch(`/api/campaign/${campaignCode}/players`, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Party request failed');
      const data: { players?: CampaignPlayerData[] } = await response.json();
      if (controller.signal.aborted) return;
      const players = data.players ?? [];
      if (!players.length) {
        setMessage('No characters have joined this campaign.');
        return;
      }
      cast.arm({
        name: 'the party',
        place: point => {
          const count = placeMapParty(
            { campaignCode, battleMapId, viewport },
            players,
            point
          );
          setMessage(
            count ? 'Party on map.' : 'The party is already on this map.'
          );
        },
      });
    } catch {
      if (!controller.signal.aborted)
        setMessage('Couldn’t place the party. Try again.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPlacing(false);
      }
    }
  };

  const handlePlaceCreature = (
    entity: Omit<EncounterEntity, 'id'>,
    hidden: boolean
  ) => {
    if (!viewport) return;
    setOpen(false);
    setMessage('');
    cast.arm({
      name: entity.name,
      place: point => {
        if (
          placeMapCreature(
            { campaignCode, battleMapId, viewport },
            entity,
            hidden,
            point
          )
        ) {
          setMessage(`${entity.name} on map.`);
        }
      },
    });
  };

  return (
    <div className="space-y-1">
      <Button
        fullWidth
        size="sm"
        onClick={handlePlaceParty}
        disabled={!viewport || placing}
      >
        {placing ? 'Loading party…' : 'Place party'}
      </Button>
      <Dialog open={open && !!viewport} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button fullWidth size="sm" disabled={!viewport}>
            Place creature
          </Button>
        </DialogTrigger>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Place creature</DialogTitle>
          </DialogHeader>
          <DialogBody>
            {open && (
              <MapCreaturePicker
                campaignCode={campaignCode}
                onPlace={handlePlaceCreature}
              />
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
      {cast.pendingName && (
        <PlacementBanner entityName={cast.pendingName} onCancel={cast.cancel} />
      )}
      {message && (
        <p role="status" className="type-small text-muted px-1">
          {message}
        </p>
      )}
    </div>
  );
}
