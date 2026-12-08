/**
 * Banner Delete API Route
 * Handles campaign banner image deletion from S3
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

    const allowed = await deleteOwnedS3Object(url, S3_KEY_PREFIXES.banner);
    if (!allowed) {
      return NextResponse.json({ error: 'URL not allowed' }, { status: 400 });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error('Banner deletion error:', error);
    return NextResponse.json(
      { error: 'Failed to delete banner' },
      { status: 500 }
    );
  }
}
