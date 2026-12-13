# DM campaign backup setup

DM campaign backups are manual and independent of the Supabase sync features. The
backup contains editable campaign data from the legacy browser stores. It
includes private notes, NPCs and shop history, saved encounters, combat logs,
calendar, magic items, maps, locations, and DM map route drafts. It stores
browser-local map assets as part of the snapshot where the source URLs are
still readable. It retains references to assets already hosted elsewhere.
Player character sheets, live player connections, and pending messages are
outside the DM snapshot. A campaign already routed to the old cloud sync or
its IndexedDB authority is refused to avoid backing up stale legacy data.

## Create a private bucket

1. Create a dedicated general-purpose S3 bucket. Keep all four **Block Public
   Access** settings on, use **Bucket owner enforced** object ownership, enable
   **Versioning**, and keep default server-side encryption enabled. The app
   checks block-public-access on every signing request and versioning before
   authorizing uploads.
2. Add a CORS rule for the exact RollKeeper origins you use. Use methods
   `GET` and `PUT` and allow `Content-Type`, `If-Match`, `If-None-Match`, and
   `x-amz-checksum-sha256`. The app creates short-lived signed URLs for direct
   browser transfers. For local testing the origin typically includes the dev
   port, such as `http://localhost:3000`.
3. Give the app's AWS principal `s3:GetBucketPublicAccessBlock`,
   `s3:GetBucketVersioning`, and `s3:ListBucketVersions` on the bucket.
   Grant `s3:PutObject`, `s3:GetObject`, and `s3:GetObjectVersion` on
   `arn:aws:s3:::YOUR_BUCKET/dm-campaign-backups/v1/*`. S3 uses
   `s3:GetObject` to evaluate the update precondition.
4. Set these values in the environment and restart or rebuild the app.

   ```dotenv
   NEXT_PUBLIC_DM_CAMPAIGN_BACKUP_ENABLED=true
   DM_BACKUP_S3_BUCKET=your-private-backup-bucket
   DM_BACKUP_S3_REGION=your-bucket-region
   ```

   Set `DM_BACKUP_S3_ACCESS_KEY_ID` and `DM_BACKUP_S3_SECRET_ACCESS_KEY` in
   `.env.local` to use keys dedicated to the backup bucket. If those are
   empty, the SDK uses its default credential chain, which supports
   environment variables and deployed IAM roles. The AWS CLI is optional.
   Keep all AWS credentials server-side.

S3 keeps the backup independently of the Redis campaign TTL. You can set a
lifecycle rule for noncurrent versions if you want to bound storage use.
Preserve at least one newer noncurrent version to keep the previous backup
available. The app accepts up to 64 MiB compressed and 128 MiB expanded,
subject to the restoring browser's storage quota.

## Try the round trip

1. On **Campaigns**, choose **Back up campaign** for a test campaign and click
   **Back up now**. For the first backup the campaign needs its live Redis
   record so the app can verify the DM. Open the campaign first if the record
   has expired.
2. Save the recovery key in a password manager. It lets its holder retrieve
   or update the private snapshot, which contains the DM's campaign data and
   the original browser DM credential. Keep it private.
3. Make an edit and back up again. In a fresh browser profile, open
   **Campaigns**, choose **Restore campaign**, and enter the key. Find the
   latest or previous backup, confirm the campaign name and date, and restore.
   Check an editable map, a private NPC note, and the campaign calendar.
