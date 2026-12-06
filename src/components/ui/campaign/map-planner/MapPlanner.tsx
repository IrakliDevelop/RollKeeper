'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/forms/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/feedback/dialog';
import { PlanEditor, type PlannerImage } from './PlanEditor';

export function MapPlanner({
  scope,
  image,
}: {
  scope: string;
  image?: PlannerImage;
}) {
  const [file, setFile] = useState<File>();
  const [local, setLocal] = useState<PlannerImage>();
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) {
      setLocal(undefined);
      return;
    }
    const src = URL.createObjectURL(file);
    setLocal({
      src,
      name: file.name,
      key: JSON.stringify([file.name, file.size, file.lastModified]),
    });
    return () => URL.revokeObjectURL(src);
  }, [file]);
  const current = local ?? image;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm">Plan a route</Button>
      </DialogTrigger>
      <DialogContent
        size={current ? 'full' : 'sm'}
        className={current ? 'h-[90dvh] gap-2 overflow-auto p-4' : undefined}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pr-12">
          <DialogTitle className="min-w-0 truncate">
            {current?.name ?? 'Plan a route'}
          </DialogTitle>
          <div className="flex flex-wrap gap-2">
            <input
              type="file"
              accept="image/*"
              hidden
              ref={picker}
              onChange={e => {
                const picked = e.target.files?.[0];
                if (picked) setFile(picked);
                e.target.value = '';
              }}
            />
            <Button size="sm" onClick={() => picker.current?.click()}>
              Open map image
            </Button>
            {local && image && (
              <Button size="sm" onClick={() => setFile(undefined)}>
                Use location map
              </Button>
            )}
          </div>
        </div>
        <DialogDescription>
          Routes are private to this browser. Reopen the same map to continue.
        </DialogDescription>
        {current && (
          <PlanEditor
            key={JSON.stringify([scope, current.key, current.src])}
            image={current}
            scope={scope}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
