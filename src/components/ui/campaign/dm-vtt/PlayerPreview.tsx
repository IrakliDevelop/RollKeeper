'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import type { Viewport } from '@fieldnotes/core';
import type { FogStyle } from '@fieldnotes/vtt';
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogTitle,
  DialogHeader,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/feedback/dialog';
import { Tooltip } from '@/components/ui/primitives/Tooltip';
import { Button } from '@/components/ui/forms/button';
import { getViewportFogManager } from '@/lib/fieldnotesVtt';
import {
  exportBattleMap,
  toExportViewport,
} from '../location-map/battleMapExport';

interface Props {
  viewport: Viewport;
  getHidden: () => Record<string, boolean>;
  getFogStyle: () => FogStyle;
}

export function PlayerPreview({ viewport, getHidden, getFogStyle }: Props) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    []
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );
  function change(next: boolean) {
    const request = ++generation.current;
    setOpen(next);
    setUrl('');
    setError(false);
    if (!next) return;
    const vp = toExportViewport(viewport);
    if (!vp) {
      setError(true);
      return;
    }
    const { w, h } = vp.getVisibleRect();
    void exportBattleMap(
      {
        ...vp,
        exportImage: options =>
          vp.exportImage({
            ...options,
            scale: Math.min(2, 1600 / Math.max(1, w, h)),
          }),
      },
      {
        name: 'preview',
        audience: 'player',
        bounds: 'view',
        format: 'png',
        dmOnlyElements: getHidden(),
        fogState: getViewportFogManager(viewport).getState(),
        fogStyle: getFogStyle(),
      }
    ).then(
      result => {
        if (request === generation.current)
          setUrl(URL.createObjectURL(result.blob));
      },
      () => {
        if (request === generation.current) setError(true);
      }
    );
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <Tooltip content="Player preview">
        <DialogTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Player preview"
            className="shrink-0 max-xl:w-9 max-xl:px-0"
            leftIcon={<Eye size={16} />}
          >
            <span className="hidden xl:inline">Player preview</span>
          </Button>
        </DialogTrigger>
      </Tooltip>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Player preview</DialogTitle>
          <DialogDescription>
            This snapshot shows the current area with player fog applied. Hidden
            objects stay hidden.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              className="mx-auto max-h-[70dvh] max-w-full object-contain"
              alt="Player view of the current map area"
            />
          ) : (
            <p className="type-body text-muted" role="status">
              {error
                ? 'Couldn’t create the preview. Close it and try again.'
                : 'Preparing preview…'}
            </p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
