#!/usr/bin/env node
/**
 * `npm run dev:seeded` — a local RollKeeper with its own Redis, the
 * battle-map relay and `next dev`, ready to load the seed dataset from
 * http://seed.localhost:<port>/dev/seed. See docs/wiki/10-testing.md
 * ("Seeded local setup").
 *
 * Every setting reaches the children through their process environment,
 * which Next.js reads before `.env.local` (process.env wins), so this never
 * edits or depends on `.env.local`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPOSE_FILE = path.join(ROOT, 'docker-compose.seed.yml');
const COMPOSE_PROJECT = 'rollkeeper-seed';
const SEED_REDIS = {
  restUrl: 'http://127.0.0.1:8089',
  restToken: 'seed_dev_token',
  redisUrl: 'redis://127.0.0.1:6389',
};
const RELAY_SECRET = 'seed-relay-secret';

const HELP = `Usage: npm run dev:seeded -- [options]

  --reset          Delete the seed Redis volume before starting
  --down           Stop the seed Redis containers on exit (the volume stays)
  --port <n>       Next.js port (default 3100)
  --relay-port <n> Battle-map relay port (default 8788)
  --no-docker      Use UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
                   (and REDIS_URL for the relay) from the environment
  --no-relay       Do not start the battle-map relay
  --help           Show this help`;

function parseArgs(argv) {
  const opts = {
    reset: false,
    down: false,
    port: 3100,
    relayPort: 8788,
    docker: true,
    relay: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`${arg} needs a port number`);
      }
      return value;
    };
    if (arg === '--reset') opts.reset = true;
    else if (arg === '--down') opts.down = true;
    else if (arg === '--port') opts.port = next();
    else if (arg === '--relay-port') opts.relayPort = next();
    else if (arg === '--no-docker') opts.docker = false;
    else if (arg === '--no-relay') opts.relay = false;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new Error(`Unknown option ${arg}. Try --help.`);
  }
  return opts;
}

function log(message) {
  process.stdout.write(`[dev:seeded] ${message}\n`);
}

function compose(args, { allowFailure = false } = {}) {
  const result = spawnSync(
    'docker',
    ['compose', '-p', COMPOSE_PROJECT, '-f', COMPOSE_FILE, ...args],
    { cwd: ROOT, stdio: 'inherit' }
  );
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`docker compose ${args.join(' ')} failed`);
  }
}

function assertDocker() {
  const result = spawnSync('docker', ['compose', 'version'], {
    stdio: 'ignore',
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      'Docker with the compose plugin is required (docker compose version failed).\n' +
        'Install Docker, or start your own Redis + serverless-redis-http and run with --no-docker.'
    );
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(label, check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await check()) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(`${label} did not become ready within ${timeoutMs / 1000}s`);
}

async function redisRestReady(url, token) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['PING']),
  });
  const body = await res.json();
  return body?.result === 'PONG';
}

/** Spawns a child in its own process group and prefixes its output. */
function startChild(name, command, args, { cwd, env }) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const prefix = chunk =>
    String(chunk)
      .split('\n')
      .filter(line => line.length > 0)
      .map(line => `[${name}] ${line}\n`)
      .join('');
  child.stdout.on('data', chunk => process.stdout.write(prefix(chunk)));
  child.stderr.on('data', chunk => process.stderr.write(prefix(chunk)));
  return child;
}

function stopChild(child) {
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise(resolve => {
    const kill = signal => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        // already gone
      }
    };
    const timer = setTimeout(() => kill('SIGKILL'), 10_000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    kill('SIGTERM');
  });
}

function redisSettings(opts) {
  if (opts.docker) return SEED_REDIS;
  const restUrl = process.env.UPSTASH_REDIS_REST_URL;
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!restUrl || !restToken) {
    throw new Error(
      '--no-docker needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in the environment.'
    );
  }
  return { restUrl, restToken, redisUrl: process.env.REDIS_URL };
}

function startRedis(opts) {
  assertDocker();
  if (opts.reset) {
    log('Deleting the seed Redis volume (--reset).');
    compose(['down', '--volumes'], { allowFailure: true });
  }
  log('Starting seed Redis (project rollkeeper-seed, REST on :8089).');
  compose(['up', '-d', '--wait']);
}

function startRelay(opts, redis) {
  const tsx = path.join(ROOT, 'relay', 'node_modules', '.bin', 'tsx');
  if (!existsSync(tsx)) {
    log(
      'relay/node_modules is missing; run `npm ci --prefix relay`. Starting without the relay.'
    );
    return null;
  }
  return startChild('relay', tsx, ['src/server.ts'], {
    cwd: path.join(ROOT, 'relay'),
    env: {
      PORT: String(opts.relayPort),
      BATTLEMAP_RELAY_SECRET: RELAY_SECRET,
      ...(redis.redisUrl ? { REDIS_URL: redis.redisUrl } : {}),
    },
  });
}

function startNext(opts, redis) {
  return startChild(
    'next',
    'npx',
    ['next', 'dev', '--turbopack', '--port', String(opts.port)],
    {
      cwd: ROOT,
      env: {
        ROLLKEEPER_DEV_SEED: '1',
        UPSTASH_REDIS_REST_URL: redis.restUrl,
        UPSTASH_REDIS_REST_TOKEN: redis.restToken,
        BATTLEMAP_RELAY_SECRET: RELAY_SECRET,
        NEXT_PUBLIC_BATTLEMAP_RELAY_URL: opts.relay
          ? `ws://localhost:${opts.relayPort}`
          : '',
        NEXT_PUBLIC_SUPABASE_AUTH_ENABLED: 'false',
        NEXT_PUBLIC_SUPABASE_DM_WORKSPACE_ENABLED: 'false',
        SUPABASE_HYBRID_GUEST_ENABLED: 'false',
        NEXT_PUBLIC_SUPABASE_HYBRID_GUEST_UI_ENABLED: 'false',
        SUPABASE_CAMPAIGN_MEMBERSHIP_ENABLED: 'false',
        NEXT_PUBLIC_SUPABASE_CAMPAIGN_MEMBERSHIP_UI_ENABLED: 'false',
      },
    }
  );
}

const children = [];
let stopping = false;

async function shutdown(opts, code) {
  if (stopping) return;
  stopping = true;
  log('Stopping…');
  await Promise.all(children.map(stopChild));
  if (opts.docker && opts.down) {
    log('Stopping seed Redis (--down); the volume stays.');
    compose(['down'], { allowFailure: true });
  }
  process.exit(code);
}

async function main(opts) {
  if (opts.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }
  const redis = redisSettings(opts);
  if (opts.docker) startRedis(opts);
  await waitFor(
    'Redis REST',
    () => redisRestReady(redis.restUrl, redis.restToken),
    60_000
  );

  process.on('SIGINT', () => void shutdown(opts, 0));
  process.on('SIGTERM', () => void shutdown(opts, 0));

  const relay = opts.relay ? startRelay(opts, redis) : null;
  if (relay) {
    children.push(relay);
    await waitFor(
      'Battle-map relay',
      async () =>
        (await fetch(`http://127.0.0.1:${opts.relayPort}/healthz`)).ok,
      60_000
    );
  }
  const next = startNext(opts, redis);
  children.push(next);
  for (const child of children) {
    child.once('exit', code => {
      if (!stopping) {
        log(`A child process exited (code ${code}); stopping the rest.`);
        void shutdown(opts, 1);
      }
    });
  }
  log('Waiting for Next.js to compile /dev/seed…');
  await waitFor(
    'Next.js',
    async () =>
      (await fetch(`http://127.0.0.1:${opts.port}/dev/seed`)).status === 200,
    240_000
  );
  log('Ready.');
  log(
    `Open http://seed.localhost:${opts.port}/dev/seed and press "Load seed data".`
  );
  log('Ctrl+C stops Next.js and the relay; Redis keeps running unless --down.');
}

let parsed;
try {
  parsed = parseArgs(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`[dev:seeded] ${error.message}\n`);
  process.exit(1);
}
main(parsed).catch(error => {
  process.stderr.write(`[dev:seeded] ${error.message}\n`);
  void shutdown(parsed, 1);
});
