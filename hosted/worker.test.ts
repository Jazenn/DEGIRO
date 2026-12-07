import { expect, test, vi } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import { workerApplication } from './worker';
import { databaseTransport, env, login, type DatabaseState } from './auth-test-support';

test('Worker entry shares one in-flight current refresh across concurrent owner requests', async () => {
  let reads = 0, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let authentications = 0, authorized!: () => void;
  const bothAuthorized = new Promise<void>(resolve => { authorized = resolve; });
  const database = databaseTransport();
  const app = workerApplication({ authQuery: async (sql, params) => {
    const result = await database(sql, params);
    if (sql.startsWith('SELECT s.google_sub') && ++authentications === 2) authorized();
    return result;
  }, refreshStore: () => ({
    read: async () => { reads++; await gate; return null; }, publish: async () => false,
  }) });
  const headers = { Cookie: (await login()).session!, Origin: env.APP_ORIGIN };
  const request = () => app(new Request(env.APP_ORIGIN+'/api/refresh', { method: 'POST', headers }), env);
  const first = request(), second = request();
  await bothAuthorized;
  await new Promise(resolve => setTimeout(resolve, 0));
  release();
  const responses = await Promise.all([first, second]);
  expect(reads).toBe(1);
  expect(await responses[0].json()).toEqual(await responses[1].json());
});

test('Worker entry fails closed across unconfigured secrets, auth, origin, and alternate API routes without touching database or assets', async () => {
  const db: DatabaseState = { sessions: new Map() };
  let assetFetches = 0;
  const workerEnv = {
    ...env,
    DATABASE_URL: 'postgres://invalid.invalid/db',
    IMPORTS_ENABLED: 'true',
    ASSETS: { fetch: async () => { assetFetches++; return new Response('unexpected asset'); } },
  };
  const app = workerApplication({ authQuery: databaseTransport(db) });

  for (const broken of [
    { ...workerEnv, GOOGLE_CLIENT_ID: '' },
    { ...workerEnv, GOOGLE_CLIENT_SECRET: '' },
    { ...workerEnv, SESSION_SECRET: 'too-short' },
    { ...workerEnv, OWNER_EMAIL: 'not-an-email' },
    { ...workerEnv, DATABASE_URL: '' },
    { ...workerEnv, APP_ORIGIN: 'http://insecure.example.test' },
  ]) {
    const response = await app(new Request(env.APP_ORIGIN + '/api/snapshot'), broken);
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ state: 'error', error: 'service_unconfigured' });
  }

  const session = (await login({}, db)).session!;
  const protectedRoutes: [string, string][] = [
    ['GET', '/api/snapshot'],
    ['GET', '/api/history?generation_id=g1&period=ALL'],
    ['GET', '/api/targets'],
    ['PUT', '/api/targets'],
    ['GET', '/api/imports'],
    ['POST', '/api/imports'],
    ['POST', '/api/imports/job-1/retry'],
    ['POST', '/api/refresh'],
    ['POST', '/api/contribution'],
    ['POST', '/api/crypto/levels'],
    ['GET', '/api/crypto/plans?coin=BTC-EUR'],
    ['POST', '/api/crypto/plans'],
    ['POST', '/api/crypto/plans/preview'],
    ['POST', '/api/crypto/stages/preview'],
    ['GET', '/api/crypto/executions?coin=BTC-EUR'],
    ['POST', '/api/crypto/executions'],
    ['POST', '/auth/logout'],
    ['GET', '/index.html'],
    ['GET', '/app.js'],
  ];

  for (const [method, path] of protectedRoutes) {
    const response = await app(new Request(env.APP_ORIGIN + path, {
      method,
      headers: method === 'GET' ? {} : { Origin: env.APP_ORIGIN },
    }), workerEnv);
    expect(response.status, `unauth ${method} ${path}`).toBe(401);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  }

  for (const [method, path] of [
    ['PUT', '/api/targets'],
    ['POST', '/api/imports'],
    ['POST', '/api/imports/job-1/retry'],
    ['POST', '/api/refresh'],
    ['POST', '/api/contribution'],
    ['POST', '/api/crypto/levels'],
    ['POST', '/api/crypto/plans'],
    ['POST', '/api/crypto/plans/preview'],
    ['POST', '/api/crypto/stages/preview'],
    ['POST', '/api/crypto/executions'],
    ['POST', '/auth/logout'],
  ] as [string, string][]) {
    for (const originHeader of [{ Origin: 'https://evil.example' }, {}] as Record<string, string>[]) {
      const response = await app(new Request(env.APP_ORIGIN + path, {
        method,
        headers: { Cookie: session, 'Content-Type': 'application/json', ...originHeader },
        body: '{}',
      }), workerEnv);
      expect(response.status, `origin check ${method} ${path}`).toBe(403);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    }
  }

  for (const path of ['/api', '/API/snapshot', '//api/snapshot', '/api/exposure', '/api/contributions/preview', '/%61pi/snapshot']) {
    const response = await app(new Request(env.APP_ORIGIN + path, { headers: { Cookie: session } }), workerEnv);
    expect(response.status, `alternate ${path}`).toBe(404);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  }

  vi.useFakeTimers();
  try {
    vi.setSystemTime(Date.now() + 30 * 24 * 60 * 60 * 1000 + 1000);
    const expired = await app(new Request(env.APP_ORIGIN + '/api/snapshot', { headers: { Cookie: session } }), workerEnv);
    expect(expired.status).toBe(401);
  } finally {
    vi.useRealTimers();
  }
  expect(assetFetches).toBe(0);
});

test('public client assets contain zero privileged connection strings, tokens, or server-only environment variables', async () => {
  const publicDir = new URL('./public/', import.meta.url);
  const files: string[] = [];
  async function walk(directory: URL, prefix = '') {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) await walk(new URL(entry.name + '/', directory), name + '/');
      else files.push(name);
    }
  }
  await walk(publicDir);
  expect(files).toEqual(expect.arrayContaining(['index.html', 'app.js', 'style.css']));

  const forbiddenPatterns: [string, RegExp][] = [
    ['server_env_name', /\b(?:DATABASE_URL|STAGING_PUBLISHER_DATABASE_URL|STAGING_EXPECTED_HOST|STAGING_EXPECTED_DATABASE|GITHUB_TOKEN|SESSION_SECRET|GOOGLE_CLIENT_SECRET|GOOGLE_CLIENT_ID|OWNER_EMAIL|CLOUDFLARE_API_TOKEN|COINGECKO_API_KEY|PGPASSWORD|PGHOST|PGHOSTADDR|PGSERVICE|PGSERVICEFILE|VITE_[A-Z0-9_]*)\b/],
    ['postgres_uri', /postgres(?:ql)?:\/\//i],
    ['neon_or_pg_tooling', /neon\.tech|neondb|@neondatabase|pg_dump|pg_restore|sslmode=|channel_binding=/i],
    ['token_prefix', /\b(?:ghp_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|GOCSPX-[A-Za-z0-9_-]+|AIza[A-Za-z0-9_-]+|npg_[A-Za-z0-9]+)\b/],
    ['bearer_header', /\bAuthorization\b.*\bBearer\b/i],
  ];

  for (const file of files) {
    expect(file).toMatch(/\.(?:html|js|css)$/);
    const content = await readFile(new URL(file, publicDir), 'utf8');
    for (const [label, pattern] of forbiddenPatterns) {
      expect(content, `${file} matched ${label}`).not.toMatch(pattern);
    }
  }
});

