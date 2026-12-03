import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { signBattleMapToken } from './token.js';
import { parseAllowedOrigins, startRelay, type RelayHandle } from './server.js';

const SECRET = 'origins-test-secret';
const ROOM = 'CAMP01_bm-1';
const ALLOWED = 'https://rollkeeper.test';

function url(port: number): string {
  const token = signBattleMapToken(
    { userId: 'p1', role: 'player', room: ROOM, exp: Date.now() + 30_000 },
    SECRET
  );
  return `ws://127.0.0.1:${port}?room=${encodeURIComponent(ROOM)}&token=${encodeURIComponent(token)}`;
}

/** Resolves 'open' or the HTTP status the upgrade was refused with. */
function outcome(socket: WebSocket): Promise<'open' | number> {
  return new Promise((resolve, reject) => {
    socket.once('open', () => resolve('open'));
    socket.once('unexpected-response', (_req, res) =>
      resolve(res.statusCode ?? 0)
    );
    socket.once('error', reject);
  });
}

describe('parseAllowedOrigins', () => {
  it('splits, trims and drops empty entries', () => {
    expect(parseAllowedOrigins(undefined)).toEqual([]);
    expect(parseAllowedOrigins('')).toEqual([]);
    expect(parseAllowedOrigins(' https://a.test , https://b.test,')).toEqual([
      'https://a.test',
      'https://b.test',
    ]);
  });
});

describe('relay origin allowlist', () => {
  let handle: RelayHandle | null = null;
  const sockets: WebSocket[] = [];

  function connect(origin?: string): WebSocket {
    const socket = new WebSocket(
      url(handle!.address().port),
      origin ? { origin } : {}
    );
    sockets.push(socket);
    return socket;
  }

  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.terminate();
    await handle?.close();
    handle = null;
  });

  it('refuses an unlisted browser origin with 403 and admits listed and origin-less clients', async () => {
    handle = await startRelay({ secret: SECRET, allowedOrigins: [ALLOWED] });
    expect(await outcome(connect('https://evil.test'))).toBe(403);
    expect(await outcome(connect(ALLOWED))).toBe('open');
    expect(await outcome(connect())).toBe('open');
  });

  it('admits every origin when no allowlist is configured', async () => {
    handle = await startRelay({ secret: SECRET, allowedOrigins: [] });
    expect(await outcome(connect('https://anything.test'))).toBe('open');
  });
});
