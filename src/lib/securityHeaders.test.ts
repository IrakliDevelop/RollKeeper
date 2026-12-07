import { describe, expect, it } from 'vitest';

import {
  buildSecurityHeaders,
  securityHeaderOptionsFromEnv,
  type SecurityHeaderOptions,
} from './securityHeaders';

const FULL: SecurityHeaderOptions = {
  isProduction: true,
  supabaseUrl: 'https://abc.supabase.co',
  relayUrl: 'wss://relay.example.test',
  s3Bucket: 'test-bucket',
  s3Region: 'eu-central-1',
  turnstileEnabled: true,
};

function headerMap(options: SecurityHeaderOptions): Map<string, string> {
  return new Map(buildSecurityHeaders(options).map(h => [h.key, h.value]));
}

function directives(options: SecurityHeaderOptions): Map<string, string[]> {
  const csp = headerMap(options).get('Content-Security-Policy-Report-Only');
  if (!csp) throw new Error('missing report-only CSP');
  return new Map(
    csp.split(';').map(part => {
      const [name, ...sources] = part.trim().split(/\s+/);
      return [name, sources];
    })
  );
}

describe('buildSecurityHeaders', () => {
  it('sets the baseline headers', () => {
    const headers = headerMap({ isProduction: true });
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    expect(headers.get('Strict-Transport-Security')).toBe(
      'max-age=63072000; includeSubDomains'
    );
  });

  it('leaves Referrer-Policy to the browser default and per-route values', () => {
    // A global value would override routes that send `no-referrer`.
    const keys = buildSecurityHeaders(FULL).map(h => h.key.toLowerCase());
    expect(keys).not.toContain('referrer-policy');
  });

  it('denies unused features but leaves clipboard and fullscreen alone', () => {
    const policy = headerMap({ isProduction: true }).get('Permissions-Policy');
    expect(policy).toContain('camera=()');
    expect(policy).toContain('microphone=()');
    expect(policy).toContain('geolocation=()');
    expect(policy).toContain('payment=()');
    expect(policy).toContain('usb=()');
    expect(policy).not.toMatch(/clipboard|fullscreen|screen-wake-lock/);
  });

  it('never emits an enforced Content-Security-Policy', () => {
    const keys = buildSecurityHeaders(FULL).map(h => h.key);
    expect(keys).not.toContain('Content-Security-Policy');
    expect(keys).toContain('Content-Security-Policy-Report-Only');
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('contains the required directives', () => {
    const d = directives({ isProduction: true });
    for (const name of [
      'default-src',
      'script-src',
      'style-src',
      'img-src',
      'font-src',
      'connect-src',
      'media-src',
      'worker-src',
      'frame-src',
      'frame-ancestors',
      'base-uri',
      'form-action',
      'object-src',
    ]) {
      expect(d.has(name), name).toBe(true);
    }
    expect(d.get('frame-ancestors')).toEqual(["'self'"]);
    expect(d.get('base-uri')).toEqual(["'self'"]);
    expect(d.get('form-action')).toEqual(["'self'"]);
    expect(d.get('object-src')).toEqual(["'none'"]);
    expect(d.get('script-src')).toContain("'unsafe-inline'");
    expect(d.get('style-src')).toContain("'unsafe-inline'");
    expect(d.get('img-src')).toEqual(
      expect.arrayContaining(["'self'", 'data:', 'blob:'])
    );
  });

  it('adds env-derived hosts when configured', () => {
    const d = directives(FULL);
    const connect = d.get('connect-src');
    expect(connect).toContain('https://abc.supabase.co');
    expect(connect).toContain('wss://relay.example.test');
    expect(connect).toContain(
      'https://test-bucket.s3.eu-central-1.amazonaws.com'
    );
    expect(d.get('media-src')).toContain(
      'https://test-bucket.s3.eu-central-1.amazonaws.com'
    );
    expect(d.get('script-src')).toContain('https://challenges.cloudflare.com');
    expect(d.get('frame-src')).toContain('https://challenges.cloudflare.com');
  });

  it('omits env-derived hosts cleanly when unset or invalid', () => {
    for (const options of [
      { isProduction: true },
      {
        isProduction: true,
        supabaseUrl: '',
        relayUrl: 'not a url',
        s3Bucket: 'test-bucket',
        s3Region: undefined,
      },
      { isProduction: true, s3Bucket: 'bad bucket"', s3Region: 'eu' },
    ] satisfies SecurityHeaderOptions[]) {
      const csp = headerMap(options).get('Content-Security-Policy-Report-Only');
      expect(csp).not.toMatch(/undefined|null|amazonaws|supabase|relay/);
      expect(csp).not.toContain('challenges.cloudflare.com');
      expect(csp).not.toMatch(/\s{2,}|;;|\s;/);
    }
  });

  it("adds 'unsafe-eval' only outside production", () => {
    expect(directives({ isProduction: true }).get('script-src')).not.toContain(
      "'unsafe-eval'"
    );
    expect(directives({ isProduction: false }).get('script-src')).toContain(
      "'unsafe-eval'"
    );
  });

  it('emits no empty or undefined source tokens', () => {
    for (const options of [{ isProduction: false }, FULL]) {
      for (const [name, sources] of directives(options)) {
        expect(sources.length, name).toBeGreaterThan(0);
        for (const source of sources) {
          expect(source).not.toBe('');
          expect(source).not.toMatch(/undefined|null/);
        }
      }
      for (const { value } of buildSecurityHeaders(options)) {
        expect(value).not.toMatch(/undefined/);
      }
    }
  });
});

describe('securityHeaderOptionsFromEnv', () => {
  it('reads the app env vars', () => {
    expect(
      securityHeaderOptionsFromEnv({
        NODE_ENV: 'production',
        NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
        NEXT_PUBLIC_BATTLEMAP_RELAY_URL: 'wss://relay.example.test',
        AWS_S3_BUCKET_NAME: 'test-bucket',
        AWS_S3_REGION: 'eu-central-1',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'site-key',
      })
    ).toEqual(FULL);
  });

  it('treats a missing NODE_ENV as non-production', () => {
    expect(securityHeaderOptionsFromEnv({}).isProduction).toBe(false);
    expect(securityHeaderOptionsFromEnv({}).turnstileEnabled).toBe(false);
  });
});
