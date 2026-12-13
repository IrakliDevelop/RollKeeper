'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Plus, Trash2, Download } from 'lucide-react';
import { useDmStore } from '@/store/dmStore';
import { Button } from '@/components/ui/forms/button';
import { Badge } from '@/components/ui/layout/badge';
import { Card } from '@/components/ui/layout/card';
import { AppHeader } from '@/components/ui/layout/AppHeader';
import { CampaignBackupDialog } from '@/components/ui/campaign/CampaignBackupDialog';
import { campaignBackupEnabled } from '@/lib/campaignBackup/protocol';
import { CopyCodeButton } from '@/components/ui/campaign/CopyCodeButton';
import { CreateCampaignDialog } from '@/components/ui/campaign/CreateCampaignDialog';
import { DmCloudWorkspaceControls } from '@/components/ui/campaign/DmCloudWorkspaceControls';
import { useHydration } from '@/hooks/useHydration';
import {
  campaignSettingsProjectionAuthorityKey,
  parseProjectionAuthorityMarker,
} from '@/lib/campaignSettingsProjectionMarker';
import { CampaignInfo } from '@/types/campaign';
import {
  alertDialog,
  confirmDialog,
} from '@/components/ui/feedback/confirm-dialog';

/**
 * Spec R2b / R8.3: whether this campaign's `campaign_settings` family is
 * routed off legacy storage (authority `indexedDB` or `postgres`) by a build
 * that ran the campaign settings cloud family.
 *
 * Deliberately flag-independent. Legacy writes are not frozen for such a
 * campaign, but they land in the legacy envelope the family no longer reads
 * from, so this dashboard hides the unsafe controls for any campaign whose
 * marker says it is routed.
 *
 * Currently routed means `indexedDB` or `postgres`; a rolled-back campaign
 * carries `legacy_restored` and is deliberately editable again -- rollback
 * exists to hand the family back to legacy storage. A campaign with no
 * marker at all is untouched.
 *
 * This reuses `campaignSettingsProjectionAuthorityKey` for the storage key
 * and `parseProjectionAuthorityMarker` for shape validation.
 */
function campaignSettingsRouted(campaignCode: string): boolean {
  if (typeof window === 'undefined') return false;
  const marker = parseProjectionAuthorityMarker(
    window.localStorage.getItem(
      campaignSettingsProjectionAuthorityKey(campaignCode)
    )
  );
  return marker?.authority === 'indexedDB' || marker?.authority === 'postgres';
}

export default function DmDashboardPage() {
  const { dmId, campaigns, addCampaign, removeCampaign } = useDmStore();
  const hasHydrated = useHydration();

  const [backupDialog, setBackupDialog] = useState<
    CampaignInfo | 'restore' | null
  >(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [playerCounts, setPlayerCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!hasHydrated || campaigns.length === 0) return;

    const fetchPlayerCounts = async () => {
      const counts: Record<string, number> = {};
      await Promise.all(
        campaigns.map(async c => {
          try {
            const res = await fetch(`/api/campaign/${c.code}/players`);
            if (res.ok) {
              const data = await res.json();
              counts[c.code] = data.players?.length ?? 0;
            }
          } catch {
            // Campaign may have expired in Redis
          }
        })
      );
      setPlayerCounts(counts);
    };

    fetchPlayerCounts();
  }, [hasHydrated, campaigns]);

  const handleCampaignCreated = (code: string, name: string) => {
    addCampaign({
      code,
      name,
      createdAt: new Date().toISOString(),
    });
  };

  const handleDeleteCampaign = async (campaign: CampaignInfo) => {
    const confirmed = await confirmDialog({
      title: `Delete ${campaign.name}?`,
      message: 'It is removed from the server and from your campaign list.',
      confirmLabel: 'Delete campaign',
      tone: 'danger',
    });
    if (!confirmed) return;

    try {
      await fetch(`/api/campaign/${campaign.code}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dmId }),
      });
    } catch {
      // Redis data may already be gone
    }

    removeCampaign(campaign.code);
  };

  const handleExportCampaign = async (campaign: CampaignInfo) => {
    try {
      const res = await fetch(`/api/campaign/${campaign.code}/players`);
      if (!res.ok) throw new Error('Campaign data not available');
      const data = await res.json();

      const exportData = {
        campaign: {
          code: campaign.code,
          name: campaign.name,
          createdAt: campaign.createdAt,
          exportedAt: new Date().toISOString(),
        },
        players: data.players,
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `campaign-${campaign.name.replace(/\s+/g, '-').toLowerCase()}-${campaign.code}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      void alertDialog({
        title: "Couldn't export the campaign",
        message: 'Ask your players to reconnect, then try again.',
      });
    }
  };

  if (!hasHydrated) {
    return (
      <div className="bg-surface flex min-h-screen items-center justify-center">
        <p className="text-muted">Loading campaigns…</p>
      </div>
    );
  }

  const totalPlayers = Object.values(playerCounts).reduce(
    (sum, n) => sum + n,
    0
  );
  const openCreateDialog = () => setCreateDialogOpen(true);

  return (
    <div className="bg-surface min-h-screen">
      <AppHeader
        title={<h1 className="type-heading text-heading">Campaigns</h1>}
      />

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {campaignBackupEnabled() && (
          <Button onClick={() => setBackupDialog('restore')}>
            Restore campaign
          </Button>
        )}
        {campaigns.length === 0 ? (
          <>
            <DmCloudWorkspaceControls campaigns={campaigns} dmId={dmId} />
            <div className="py-12 text-center">
              <h2 className="type-subheading text-heading">
                Create your first campaign
              </h2>
              <p className="type-body text-muted mx-auto mt-2 max-w-md">
                Players join with the campaign code, and their characters appear
                on the campaign page.
              </p>
              <Button
                className="mt-4"
                variant="primary"
                leftIcon={<Plus size={18} aria-hidden />}
                onClick={openCreateDialog}
              >
                Create campaign
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button
                variant="primary"
                leftIcon={<Plus size={18} aria-hidden />}
                onClick={openCreateDialog}
              >
                Create campaign
              </Button>
              <p className="type-small text-muted">
                {`${campaigns.length} ${campaigns.length === 1 ? 'campaign' : 'campaigns'} · ${totalPlayers} ${totalPlayers === 1 ? 'player' : 'players'} connected`}
              </p>
            </div>

            <DmCloudWorkspaceControls campaigns={campaigns} dmId={dmId} />

            <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {campaigns.map(campaign => (
                <CampaignCard
                  key={campaign.code}
                  campaign={campaign}
                  playerCount={playerCounts[campaign.code] ?? 0}
                  onDelete={handleDeleteCampaign}
                  onExport={handleExportCampaign}
                  onBackup={
                    campaignBackupEnabled() ? setBackupDialog : undefined
                  }
                />
              ))}
            </div>
          </>
        )}
      </main>

      {backupDialog && (
        <CampaignBackupDialog
          campaign={backupDialog === 'restore' ? undefined : backupDialog}
          dmId={dmId}
          onClose={() => setBackupDialog(null)}
        />
      )}

      <CreateCampaignDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        onCampaignCreated={handleCampaignCreated}
        dmId={dmId}
      />
    </div>
  );
}

function CampaignCard({
  campaign,
  playerCount,
  onDelete,
  onExport,
  onBackup,
}: {
  campaign: CampaignInfo;
  playerCount: number;
  onDelete: (campaign: CampaignInfo) => void;
  onExport: (campaign: CampaignInfo) => void;
  onBackup?: (campaign: CampaignInfo) => void;
}) {
  // Spec R2b: flag-independent -- see the `campaignSettingsRouted` doc
  // comment above.
  const routed = campaignSettingsRouted(campaign.code);
  const nameId = `campaign-${campaign.code}-name`;

  return (
    <Card
      data-testid={`campaign-card-${campaign.code}`}
      padding="none"
      className="min-w-0 overflow-hidden"
    >
      {campaign.bannerUrl && (
        <div className="relative h-24 w-full">
          <Image
            src={campaign.bannerUrl}
            alt=""
            fill
            className="object-cover"
            sizes="(max-width: 640px) 100vw, 33vw"
          />
        </div>
      )}
      <div className="p-4 sm:p-5">
        <h2 id={nameId} className="type-subheading text-heading break-words">
          {campaign.name}
        </h2>
        <p className="type-small text-body mt-1">
          {playerCount} {playerCount === 1 ? 'player' : 'players'} connected
        </p>
        <p className="type-small text-muted mt-1">
          Created {new Date(campaign.createdAt).toLocaleDateString()}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="type-small text-muted">Code</span>
          <CopyCodeButton code={campaign.code} />
          {routed && <Badge variant="success">Synced</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-4">
          {/* Spec R2b: once routed, this campaign's settings are owned by
              the campaign-detail page's IndexedDB-aware controls, not by
              this dashboard -- "Manage" links there instead of offering
              the legacy "Open campaign" affordance. */}
          <Button asChild size="sm" variant={routed ? 'outline' : 'secondary'}>
            <Link
              href={`/dm/campaign/${campaign.code}`}
              aria-describedby={nameId}
            >
              {routed ? 'Manage' : 'Open campaign'}
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onExport(campaign)}
            aria-label={`Export ${campaign.name}`}
          >
            <Download size={16} aria-hidden />
          </Button>
          {onBackup && (
            <Button size="sm" onClick={() => onBackup(campaign)}>
              Back up campaign
            </Button>
          )}
          {!routed && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => onDelete(campaign)}
              aria-label={`Delete ${campaign.name}`}
            >
              <Trash2 size={16} aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
