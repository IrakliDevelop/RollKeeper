/**
 * Avatar Delete API Route
 * Handles avatar image deletion from S3
 */

import { NextRequest, NextResponse } from 'next/server';
import { S3_KEY_PREFIXES } from '@/utils/s3ObjectKey';
import { deleteOwnedS3Object } from '@/utils/s3Upload';

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const url = searchParams.get('url');

    if (!url) {
      return NextResponse.json({ error: 'No URL provided' }, { status: 400 });
    }

    const allowed = await deleteOwnedS3Object(url, S3_KEY_PREFIXES.avatar);
    if (!allowed) {
      return NextResponse.json({ error: 'URL not allowed' }, { status: 400 });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error('Avatar deletion error:', error);
    // Return success even on error - we don't want deletion failures to break the app
    return NextResponse.json({ success: true }, { status: 200 });
  }
}
