'use client';

import { useState } from 'react';

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/feedback/dialog';
import { Button } from '@/components/ui/forms/button';
import { Input } from '@/components/ui/forms/input';
import {
  backUpCampaign,
  CampaignBackupError,
  lastBackupSlot,
  loadCampaignBackup,
  recoveryKeySlot,
} from '@/lib/campaignBackup/client';
import {
  campaignFromSnapshot,
  CampaignSnapshotError,
  restoreCampaignSnapshot,
} from '@/lib/campaignBackup/snapshot';
import type { CampaignInfo } from '@/types/campaign';

const messages: Record<string, string> = {
  authority:
    'This campaign has data managed by the old cloud sync. A browser snapshot would be incomplete.',
  conflict:
    'Restoring here would overwrite campaign data. Use a fresh browser profile.',
  denied:
    'RollKeeper could not verify the DM. Open the campaign, then try backing it up again.',
  invalid: 'RollKeeper could not read the campaign data.',
  'invalid-key': 'Enter the full recovery key from the campaign backup.',
  'local-write':
    'This browser could not save the restored campaign. Free some browser storage or try a fresh profile.',
  missing: 'This key has no backup for the selected version.',
  retry:
    'Another backup finished first. Back up the campaign again to save this copy.',
  'too-large':
    'The campaign is too large for online backup. Keep your local exports.',
  unavailable: 'Campaign backup storage is unavailable. Try again later.',
};

export function CampaignBackupDialog({
  campaign,
  dmId,
  onClose,
}: {
  campaign?: CampaignInfo;
  dmId: string;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [key, setKey] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [savedAt, setSavedAt] = useState(() =>
    campaign ? localStorage.getItem(lastBackupSlot(campaign.code)) : null
  );
  const [receipt, setReceipt] = useState(() =>
    campaign && savedAt
      ? localStorage.getItem(recoveryKeySlot(campaign.code))
      : null
  );
  const [preview, setPreview] =
    useState<Awaited<ReturnType<typeof loadCampaignBackup>>>();

  async function handleAction(previous = false) {
    setBusy(true);
    setMessage('');
    setPreview(undefined);
    setCopyStatus('');
    try {
      if (campaign) {
        const backup = await backUpCampaign(localStorage, campaign.code, dmId);
        setReceipt(backup.recoveryKey);
        setSavedAt(backup.savedAt);
      } else {
        setPreview(await loadCampaignBackup(key, previous));
      }
    } catch (error) {
      const reason =
        error instanceof CampaignBackupError ||
        error instanceof CampaignSnapshotError
          ? error.reason
          : '';
      setMessage(
        messages[reason] ??
          (campaign
            ? 'The campaign backup could not be saved. Check your connection and try again.'
            : 'The campaign backup could not be downloaded. Check your connection and try again.')
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyKey() {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(receipt);
      setCopyStatus('Recovery key copied.');
    } catch {
      setCopyStatus('Select the recovery key and copy it.');
    }
  }

  function handleRestore() {
    if (!preview) return;
    try {
      const code = preview.snapshot.campaignCode;
      restoreCampaignSnapshot(
        localStorage,
        preview.snapshot,
        preview.recoveryKey,
        recoveryKeySlot(code)
      );
      try {
        localStorage.setItem(lastBackupSlot(code), preview.savedAt);
      } catch {
        // The snapshot and recovery key are already saved.
      }
      window.location.reload();
    } catch (error) {
      setMessage(
        error instanceof CampaignSnapshotError
          ? messages[error.reason]
          : messages['local-write']
      );
    }
  }

  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {campaign ? `Back up ${campaign.name}` : 'Restore a campaign'}
          </DialogTitle>
          <DialogDescription>
            {campaign
              ? 'Save a private copy of this campaign from this browser.'
              : 'Use the recovery key from the DM’s campaign backup.'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          {campaign ? (
            <>
              {savedAt && (
                <p role="status" className="type-small text-body">
                  Last backup: {new Date(savedAt).toLocaleString()}
                </p>
              )}
              {receipt && (
                <>
                  <Input
                    label="Recovery key"
                    value={receipt}
                    readOnly
                    helperText="Keep this key in your password manager. It grants access to the campaign backup."
                  />
                  <Button size="sm" onClick={handleCopyKey}>
                    Copy recovery key
                  </Button>
                  {copyStatus && (
                    <p role="status" className="type-small text-muted">
                      {copyStatus}
                    </p>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <Input
                label="Recovery key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                value={key}
                onChange={event => {
                  setKey(event.target.value);
                  setPreview(undefined);
                  setMessage('');
                }}
              />
              {preview && (
                <p role="status" className="type-small text-body">
                  {campaignFromSnapshot(preview.snapshot).name} ·{' '}
                  {new Date(preview.savedAt).toLocaleString()}
                </p>
              )}
            </>
          )}
          {message && (
            <p role="alert" className="type-small text-blood-text">
              {message}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose} disabled={busy}>
            Close
          </Button>
          {campaign ? (
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void handleAction()}
            >
              {busy ? 'Backing up…' : 'Back up now'}
            </Button>
          ) : (
            <>
              <Button
                disabled={busy || !key.trim()}
                onClick={() => void handleAction(true)}
              >
                Find previous backup
              </Button>
              <Button
                disabled={busy || !key.trim()}
                onClick={() => void handleAction()}
              >
                {busy ? 'Looking for backup…' : 'Find latest backup'}
              </Button>
              {preview && (
                <Button variant="primary" onClick={handleRestore}>
                  Restore campaign
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
