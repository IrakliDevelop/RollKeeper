import { NextRequest, NextResponse } from 'next/server';
import { getRedis, refreshCampaignTTL, SLIDING_TTL_SECONDS } from '@/lib/redis';
import {
  clearInitiativeSubmissions,
  readInitiativeSubmissions,
  removeInitiativeSubmission,
  storeInitiativeSubmission,
} from '@/lib/initiativeSubmissionStore';
import type { InitiativeSubmission } from '@/types/sharedState';
import {
  guestDeniedResponse,
  rejectHybridGuestPrivilegeEscalation,
  requireGuestPlayerBinding,
} from '@/lib/guestRouteResponses';
import { authorizeHybridGuestRoute } from '@/lib/supabase/guestSessionServer';

// Player submits (or resubmits) their initiative total for the active request.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const body = (await request.json()) as InitiativeSubmission;
    const guest = await authorizeHybridGuestRoute(
      request,
      code,
      'initiative:submit',
      true
    );
    if (guest.mode === 'denied') return guestDeniedResponse(guest);
    if (guest.mode === 'guest') {
      const bound = requireGuestPlayerBinding(guest, [body.playerId]);
      if (!bound) {
        return NextResponse.json(
          { error: 'Guest player binding does not match' },
          { status: 403 }
        );
      }
      body.playerId = bound;
    }
    if (!body.requestId || !body.playerId || typeof body.value !== 'number') {
      return NextResponse.json(
        { error: 'requestId, playerId and numeric value are required' },
        { status: 400 }
      );
    }
    const redis = getRedis();
    await storeInitiativeSubmission(
      redis,
      code,
      {
        requestId: body.requestId,
        playerId: body.playerId,
        value: body.value,
        submittedAt: Date.now(),
      },
      SLIDING_TTL_SECONDS
    );
    await refreshCampaignTTL(redis, code);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error storing initiative submission:', error);
    return NextResponse.json(
      { error: 'Failed to store initiative submission' },
      { status: 500 }
    );
  }
}

// DM reads all pending submissions.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const guestDenied = rejectHybridGuestPrivilegeEscalation(request);
  if (guestDenied) return guestDenied;
  try {
    const { code } = await params;
    const submissions = await readInitiativeSubmissions(getRedis(), code);
    return NextResponse.json({ submissions });
  } catch (error) {
    console.error('Error reading initiative submissions:', error);
    return NextResponse.json(
      { error: 'Failed to read initiative submissions' },
      { status: 500 }
    );
  }
}

// DM deletes one applied submission (?playerId=...) or clears them all.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const guestDenied = rejectHybridGuestPrivilegeEscalation(request);
  if (guestDenied) return guestDenied;
  try {
    const { code } = await params;
    const playerId = request.nextUrl.searchParams.get('playerId');
    const redis = getRedis();
    if (!playerId) {
      await clearInitiativeSubmissions(redis, code);
    } else {
      await removeInitiativeSubmission(redis, code, playerId);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error clearing initiative submissions:', error);
    return NextResponse.json(
      { error: 'Failed to clear initiative submissions' },
      { status: 500 }
    );
  }
}
