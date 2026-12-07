/**
 * Security headers applied to every response by `next.config.ts`.
 *
 * The Content-Security-Policy is report-only: violations are logged to the
 * browser console and nothing is blocked. Every source below comes from an
 * inventory of what the app loads; see docs/wiki/01-architecture-overview.md
 * ("Security headers") before adding a host.
 */

export interface SecurityHeader {
  key: string;
  value: string;
}

export interface SecurityHeaderOptions {
  /** Production builds drop `'unsafe-eval'` (React dev tooling needs it). */
  isProduction: boolean;
  /** NEXT_PUBLIC_SUPABASE_URL: browser auth/data requests. */
  supabaseUrl?: string;
  /** NEXT_PUBLIC_BATTLEMAP_RELAY_URL: battle-map relay websocket. */
  relayUrl?: string;
  /** AWS_S3_BUCKET_NAME + AWS_S3_REGION: presigned PUT uploads, media. */
  s3Bucket?: string;
  s3Region?: string;
  /** NEXT_PUBLIC_TURNSTILE_SITE_KEY is set: the sign-in page loads Turnstile. */
  turnstileEnabled?: boolean;
}

type Env = Record<string, string | undefined>;

const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
// frimousse (calendar marker emoji picker) fetches its emoji data here.
const EMOJI_DATA_ORIGIN = 'https://cdn.jsdelivr.net';

// Features nothing in the app or its dependencies uses. Clipboard,
// fullscreen and autoplay (pollyroll dice audio) are used, so not listed.
const DENIED_FEATURES = [
  'accelerometer',
  'bluetooth',
  'browsing-topics',
  'camera',
  'display-capture',
  'geolocation',
  'gyroscope',
  'hid',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'serial',
  'usb',
  'xr-spatial-tracking',
];

const S3_NAME_PATTERN = /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/;

function originOf(url: string | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  try {
    const { origin } = new URL(trimmed);
    return origin && origin !== 'null' ? origin : null;
  } catch {
    return null;
  }
}

function s3Origin(bucket?: string, region?: string): string | null {
  const b = bucket?.trim();
  const r = region?.trim();
  if (!b || !r || !S3_NAME_PATTERN.test(b) || !S3_NAME_PATTERN.test(r)) {
    return null;
  }
  return `https://${b}.s3.${r}.amazonaws.com`;
}

function directive(name: string, sources: (string | null | false)[]): string {
  const tokens = sources.filter(
    (source): source is string => typeof source === 'string' && source !== ''
  );
  return [name, ...new Set(tokens)].join(' ');
}

export function buildContentSecurityPolicy(
  options: SecurityHeaderOptions
): string {
  const supabase = originOf(options.supabaseUrl);
  const relay = originOf(options.relayUrl);
  const s3 = s3Origin(options.s3Bucket, options.s3Region);
  const turnstile = options.turnstileEnabled ? TURNSTILE_ORIGIN : null;

  return [
    directive('default-src', ["'self'"]),
    directive('script-src', [
      "'self'",
      // Next.js bootstrap and the pre-hydration theme/storage scripts are
      // inline without a nonce.
      "'unsafe-inline'",
      !options.isProduction && "'unsafe-eval'",
      turnstile,
    ]),
    directive('style-src', ["'self'", "'unsafe-inline'"]),
    // Token portraits accept any pasted https URL.
    directive('img-src', ["'self'", 'data:', 'blob:', 'https:']),
    directive('font-src', ["'self'", 'data:']),
    directive('connect-src', [
      "'self'",
      'data:',
      'blob:',
      supabase,
      relay,
      s3,
      EMOJI_DATA_ORIGIN,
    ]),
    directive('media-src', ["'self'", 'blob:', s3]),
    directive('worker-src', ["'self'", 'blob:']),
    directive('frame-src', ["'self'", turnstile]),
    directive('frame-ancestors', ["'self'"]),
    directive('base-uri', ["'self'"]),
    directive('form-action', ["'self'"]),
    directive('object-src', ["'none'"]),
  ].join('; ');
}

export function buildSecurityHeaders(
  options: SecurityHeaderOptions
): SecurityHeader[] {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    // No global Referrer-Policy: next.config headers override a route's own
    // value, and several API routes send `no-referrer` on purpose. The
    // browser default is already strict-origin-when-cross-origin.
    // No page frames another today; SAMEORIGIN keeps that option open.
    // Matches `frame-ancestors 'self'` below.
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    {
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains',
    },
    {
      key: 'Permissions-Policy',
      value: DENIED_FEATURES.map(feature => `${feature}=()`).join(', '),
    },
    {
      key: 'Content-Security-Policy-Report-Only',
      value: buildContentSecurityPolicy(options),
    },
  ];
}

export function securityHeaderOptionsFromEnv(env: Env): SecurityHeaderOptions {
  return {
    isProduction: env.NODE_ENV === 'production',
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    relayUrl: env.NEXT_PUBLIC_BATTLEMAP_RELAY_URL,
    s3Bucket: env.AWS_S3_BUCKET_NAME,
    s3Region: env.AWS_S3_REGION,
    turnstileEnabled: Boolean(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()),
  };
}
