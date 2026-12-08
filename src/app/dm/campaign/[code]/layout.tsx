'use client';

import type { ReactNode } from 'react';
import { useParams } from 'next/navigation';

import { ShopSalesSyncProvider } from '@/components/ui/campaign/ShopSalesSyncProvider';

/**
 * Layouts persist across navigations between the child routes, so this is the
 * single mount point of the shop-sales reconciliation owner for the whole
 * campaign route group. `ShopSalesSyncProvider` (VTT merchants Slice 3, Task
 * 13a) only ever reconciles server-recorded sales into `npcStore`, but belongs
 * here because it must run regardless of which route or NPC dialog the DM is
 * on, not only while a specific NPC's Shop tab happens to be open. The
 * provider renders no DOM, so every route below keeps its existing markup.
 */
export default function CampaignRouteLayout({
  children,
}: {
  children: ReactNode;
}) {
  const params = useParams<{ code: string }>();

  return (
    <ShopSalesSyncProvider campaignCode={params.code}>
      {children}
    </ShopSalesSyncProvider>
  );
}
