'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/forms/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/feedback/dialog';
import { CustomConditionLibraryEditor } from '@/components/ui/encounter/custom-conditions/CustomConditionLibraryEditor';
import { cleanCustomConditions } from '@/utils/customConditions';
import type { CustomCondition } from '@/types/encounter';

export interface CampaignConditionsSettingProps {
  conditions: CustomCondition[];
  onConditionsChange: (next: CustomCondition[]) => void;
}

function countLabel(count: number): string {
  if (count === 0) return 'None yet.';
  return count === 1 ? '1 condition.' : `${count} conditions.`;
}

/** Settings row for the campaign's custom conditions, edited in a dialog. */
export function CampaignConditionsSetting({
  conditions,
  onConditionsChange,
}: CampaignConditionsSettingProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CustomCondition[]>(conditions);

  const handleOpenChange = (next: boolean) => {
    if (next) setDraft(conditions);
    setOpen(next);
  };

  const handleSave = () => {
    onConditionsChange(cleanCustomConditions(draft));
    setOpen(false);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4 lg:flex-col lg:items-stretch">
      <div className="min-w-0">
        <p className="type-ui text-heading">Custom conditions</p>
        <p className="type-small text-muted">
          {`Offered with the built-in conditions for creatures in this campaign's encounters. ${countLabel(conditions.length)}`}
        </p>
      </div>
      <Button type="button" size="sm" onClick={() => handleOpenChange(true)}>
        Edit conditions
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Custom conditions</DialogTitle>
            <DialogDescription>
              Players see a condition&apos;s name, icon and description when it
              is on their character or on a creature whose conditions you share.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <CustomConditionLibraryEditor
              conditions={draft}
              onChange={setDraft}
              showIntro={false}
            />
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" variant="primary" onClick={handleSave}>
              Save conditions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
