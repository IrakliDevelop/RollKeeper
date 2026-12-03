import { NextRequest, NextResponse } from 'next/server';
import {
  getRedis,
  campaignKey,
  campaignPlayersKey,
  campaignPlayerKey,
  refreshCampaignTTL,
  SLIDING_TTL_SECONDS,
} from '@/lib/redis';
import { CampaignData } from '@/types/campaign';

import {
  guestDeniedResponse,
  rejectHybridGuestPrivilegeEscalation,
} from '@/lib/guestRouteResponses';
import { authorizeHybridGuestRoute } from '@/lib/supabase/guestSessionServer';
import { authorizeCampaignMembershipRoute } from '@/lib/supabase/campaignMembershipServer';
import { validateCampaignMembershipMutation } from '@/lib/campaignMembershipSecurity';

type CoreMutationAuthority = 'legacy' | 'account';

async function authorizeCampaignCoreMutation(
  request: NextRequest,
  code: string
): Promise<NextResponse | CoreMutationAuthority> {
  const membership = await authorizeCampaignMembershipRoute(code, true);
  if (membership.mode === 'denied') {
    return NextResponse.json(
      { error: 'Account membership is required' },
      { status: membership.status }
    );
  }
  if (membership.mode !== 'account') return 'legacy';
  const security = validateCampaignMembershipMutation(request);
  if (!security.ok) {
    return NextResponse.json(
      { error: security.error },
      { status: security.status }
    );
  }
  if (
    membership.principal.role !== 'owner' &&
    membership.principal.role !== 'dm'
  ) {
    return NextResponse.json(
      { error: 'Campaign owner authorization is required' },
      { status: 403 }
    );
  }
  return 'account';
}

async function readRequestDmId(request: NextRequest): Promise<string | null> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return null;
  const dmId = (body as { dmId?: unknown }).dmId;
  return typeof dmId === 'string' && dmId.length > 0 ? dmId : null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const membership = await authorizeCampaignMembershipRoute(code, false);
    if (membership.mode === 'denied') {
      return NextResponse.json(
        { error: 'Account membership is required' },
        { status: membership.status }
      );
    }
    const guest =
      membership.mode === 'legacy'
        ? await authorizeHybridGuestRoute(request, code, 'campaign:read')
        : ({ mode: 'legacy' } as const);
    if (guest.mode === 'denied') return guestDeniedResponse(guest);
    const redis = getRedis();

    const data = await redis.get<string>(campaignKey(code));
    if (!data) {
      return NextResponse.json(
        { error: 'Campaign not found' },
        { status: 404 }
      );
    }

    const campaign: CampaignData =
      typeof data === 'string' ? JSON.parse(data) : data;

    await refreshCampaignTTL(redis, code);

    // dmId is the DM's only credential in legacy mode, so it never leaves
    // the server.
    return NextResponse.json({
      code,
      campaign: {
        campaignName: campaign.campaignName,
        createdAt: campaign.createdAt,
      },
    });
  } catch (error) {
    console.error('Error fetching campaign:', error);
    return NextResponse.json(
      { error: 'Failed to fetch campaign' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const guestDenied = rejectHybridGuestPrivilegeEscalation(request);
  if (guestDenied) return guestDenied;
  try {
    const { code } = await params;
    const authority = await authorizeCampaignCoreMutation(request, code);
    if (authority instanceof NextResponse) return authority;
    const body = await request.json();
    const { dmId, campaignName, createdAt } = body;

    if (!dmId || !campaignName) {
      return NextResponse.json(
        { error: 'dmId and campaignName are required' },
        { status: 400 }
      );
    }

    const redis = getRedis();

    // Only create when absent (true expiry restore). If a record exists,
    // the caller must already be its DM — PUT must not transfer ownership.
    const existingRaw = await redis.get<string>(campaignKey(code));
    if (existingRaw) {
      const existing: CampaignData =
        typeof existingRaw === 'string' ? JSON.parse(existingRaw) : existingRaw;
      if (existing.dmId !== dmId) {
        return NextResponse.json(
          { error: 'dmId does not match campaign owner' },
          { status: 403 }
        );
      }
    }

    const campaignData: CampaignData = {
      dmId,
      campaignName,
      createdAt: createdAt || new Date().toISOString(),
    };

    await Promise.all([
      redis.set(campaignKey(code), JSON.stringify(campaignData), {
        ex: SLIDING_TTL_SECONDS,
      }),
      redis.sadd(campaignPlayersKey(code), '__init__'),
      redis.expire(campaignPlayersKey(code), SLIDING_TTL_SECONDS),
    ]);

    return NextResponse.json({ code, campaign: campaignData });
  } catch (error) {
    console.error('Error upserting campaign:', error);
    return NextResponse.json(
      { error: 'Failed to upsert campaign' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const guestDenied = rejectHybridGuestPrivilegeEscalation(request);
  if (guestDenied) return guestDenied;
  try {
    const { code } = await params;
    const authority = await authorizeCampaignCoreMutation(request, code);
    if (authority instanceof NextResponse) return authority;
    const redis = getRedis();

    const existingRaw = await redis.get<string>(campaignKey(code));
    if (!existingRaw) {
      return NextResponse.json(
        { error: 'Campaign not found' },
        { status: 404 }
      );
    }

    if (authority === 'legacy') {
      const existing: CampaignData =
        typeof existingRaw === 'string' ? JSON.parse(existingRaw) : existingRaw;
      const dmId = await readRequestDmId(request);
      if (!dmId || existing.dmId !== dmId) {
        return NextResponse.json(
          { error: 'dmId does not match campaign owner' },
          { status: 403 }
        );
      }
    }

    const playerIds = await redis.smembers(campaignPlayersKey(code));
    const keysToDelete = [
      campaignKey(code),
      campaignPlayersKey(code),
      ...playerIds
        .filter(id => id !== '__init__')
        .map(id => campaignPlayerKey(code, id)),
    ];

    if (keysToDelete.length > 0) {
      await redis.del(...keysToDelete);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting campaign:', error);
    return NextResponse.json(
      { error: 'Failed to delete campaign' },
      { status: 500 }
    );
  }
}
