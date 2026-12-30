/**
 * The seed loader exists only in local development: `next dev` (never a
 * production build) started with `ROLLKEEPER_DEV_SEED=1`, which
 * `npm run dev:seeded` sets. Both the API route and the page check this.
 */
export function isDevSeedEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.NODE_ENV !== 'production' && env.ROLLKEEPER_DEV_SEED === '1';
}
