import { expect, test, vi } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { NeonSnapshotStore } from './snapshot-store';
import { createApplication } from './application';
import { historyRequest } from './history-store';
import { tokenHash } from './auth-store';
import { handleImports, ImportStore } from './import-store';
import { TargetsStore } from './targets';

import { env, application as app, login, databaseTransport, type DatabaseState } from './auth-test-support';
async function token() { return (await login()).session!; }

test('generation-pinned history and detail routes authorize before reading and reject malformed selections', async () => {
  const seen: unknown[] = [];
  const handle = createApplication({ readAccepted: async () => null, authQuery: databaseTransport(),
    readHistory: async value => { seen.push(value); return { state: 'unavailable', generation_id: value.generation_id, reason: 'history_not_supplied' }; } });
  const path = '/api/history?generation_id=original&period=ALL&offset=7';
  expect((await handle(new Request(env.APP_ORIGIN + path), env)).status).toBe(401);
  expect(seen).toHaveLength(0);
  const headers = { Cookie: await token() };
  const response = await handle(new Request(env.APP_ORIGIN + path, { headers }), env);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(seen).toEqual([historyRequest({ generation_id: 'original', period: 'ALL', offset: '7' })]);
  expect((await handle(new Request(env.APP_ORIGIN + '/api/history?generation_id=original&period=ALL&period=1Y', { headers }), env)).status).toBe(400);
  expect((await handle(new Request(env.APP_ORIGIN + '/api/history?generation_id=original&period=bad', { headers }), env)).status).toBe(400);
  expect((await handle(new Request(env.APP_ORIGIN + path, { method: 'POST', headers }), env)).status).toBe(405);
});

test('every private route rejects an unauthenticated request before reading assets or data', async () => {
  for (const path of ['/index.html', '/app.js', '/api/snapshot', '/versions/old', '/preview']) {
    const response = await app()(new Request(env.APP_ORIGIN + path), env);
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  }
});
test('cryptographically authenticated owner can read persisted decimal strings and unavailable values intact', async () => {
  const snapshot = { generation_id: 'generation-1', published_at: '2026-10-22T00:00:00Z', data_classification: 'synthetic',
    read_model: { ledger_version: 'ledger-1', settings_version: 'settings-1', calculation_version: 'decimal-accounting-v1',
      ledger: { market_value_eur: '1100.0000000000000001', net_gain_eur: null }, diagnostics: ['missing_cost'] } };
  const response = await app(async () => snapshot)(new Request(env.APP_ORIGIN + '/api/snapshot', {
    headers: { Cookie: await token() },
  }), env);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ state: 'ready', snapshot });
});
test('plain identity headers cannot authorize private routes or writes', async () => {
  for (const path of ['/api/snapshot', '/app.js', '/preview/version']) {
    expect((await app()(new Request(env.APP_ORIGIN + path, { headers: { 'Cf-Access-Authenticated-User-Email': env.OWNER_EMAIL } }), env)).status).toBe(401);
  }
});

test('empty and storage failure remain explicit and never substitute synthetic values', async () => {
  const request = new Request(env.APP_ORIGIN + '/api/snapshot', { headers: { Cookie: await token() } });
  expect(await (await app()(request, env)).json()).toEqual({ state: 'empty' });
  const failed = await app(async () => { throw Error('secret database connection'); })(request, env);
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ state: 'error', error: 'snapshot_unavailable' });
  expect((await app()(request, { ...env, OWNER_EMAIL: '' })).status).toBe(503);
});
test('persisted canonical Snapshot is returned intact and a broken accepted generation is an error', async () => {
  const model = JSON.parse(await readFile(new URL('./synthetic.fixture', import.meta.url), 'utf8'));
  const row = { generation_id: 'synthetic-1', published_at: '2026-10-22T00:00:00Z', data_classification: 'synthetic', read_model: model };
  // SQL transport is the database system boundary. Live verification uses this same store.
  const store = new NeonSnapshotStore(async () => [row]);
  const request = new Request(env.APP_ORIGIN + '/api/snapshot', { headers: { Cookie: await token() } });
  const response = await app(() => store.readAccepted())(request, env);
  expect(await response.json()).toEqual({ state: 'ready', snapshot: row });
  const corrupt = new NeonSnapshotStore(async () => [{ ...row, read_model: { ...model, ledger: null } }]);
  expect((await app(() => corrupt.readAccepted())(request, env)).status).toBe(503);
});
test('missing required canonical values or malformed decimals never appear as a ready generation', async () => {
  const original = JSON.parse(await readFile(new URL('./synthetic.fixture', import.meta.url), 'utf8'));
  const request = new Request(env.APP_ORIGIN + '/api/snapshot', { headers: { Cookie: await token() } });
  const edits = [
    (model: any) => { delete model.ledger.equity_eur; },
    (model: any) => { model.ledger.cash_balance_eur = 'NaN'; },
    (model: any) => { model.ledger.positions[0].quantity = 1; },
    (model: any) => { delete model.ledger.positions[0].lots[0].cost_eur; },
    (model: any) => { delete model.observed_prices.SYNTHETIC.observed_at; },
    (model: any) => { model.cutoff = 'yesterday'; },
    (model: any) => { model.settings_version = ''; },
  ];
  for (const edit of edits) {
    const model = structuredClone(original); edit(model);
    const store = new NeonSnapshotStore(async () => [{ generation_id: 'broken', published_at: '2026-10-22T00:00:00Z', data_classification: 'synthetic', read_model: model }]);
    expect((await app(() => store.readAccepted())(request, env)).status).toBe(503);
  }
});
test('HEAD responses have no body and owner-only write routes require the configured origin', async () => {
  const headers = { Cookie: await token() };
  const head = await app()(new Request(env.APP_ORIGIN + '/api/snapshot', { method: 'HEAD', headers }), env);
  expect(await head.text()).toBe('');
  expect((await app()(new Request(env.APP_ORIGIN + '/api/snapshot', { method: 'POST', headers }), env)).status).toBe(403);
  expect((await app()(new Request(env.APP_ORIGIN + '/api/snapshot', { method: 'POST', headers: { ...headers, Origin: env.APP_ORIGIN } }), env)).status).toBe(405);
  expect((await app()(new Request(env.APP_ORIGIN + '/app.js', { headers }), env)).headers.get('cache-control')).toBe('private, no-store');
});

test('accepted history must share ledger version and have completed UTC cutoff', async () => {
  const original = JSON.parse(await readFile(new URL('./synthetic.fixture', import.meta.url), 'utf8'));
  const request = new Request(env.APP_ORIGIN + '/api/snapshot', { headers: { Cookie: await token() } });
  for (const history of [
    { schema_version: 'observed-history-v1', ledger_version: 'wrong', settings_version: original.settings_version, cutoff: '2026-01-11T00:00:00Z', periods: {}, diagnostics: ['missing'] },
    { schema_version: 'observed-history-v1', ledger_version: original.ledger_version, settings_version: original.settings_version, cutoff: '2026-01-11T12:00:00Z', periods: {}, diagnostics: ['missing'] },
  ]) {
    const store = new NeonSnapshotStore(async () => [{ generation_id: 'broken-history', published_at: '2026-10-22T00:00:00Z', data_classification: 'synthetic', read_model: { ...original, portfolio_history: history } }]);
    expect((await app(() => store.readAccepted())(request, env)).status).toBe(503);
  }
});


test('finalized history retains its own financial settings version after target-only edits', async () => {
  const model = JSON.parse(await readFile(new URL('./synthetic.fixture', import.meta.url), 'utf8'));
  model.portfolio_history = { schema_version: 'observed-history-v1', ledger_version: model.ledger_version, settings_version: 'original-financial-evidence', cutoff: '2026-01-11T00:00:00Z', periods: {}, diagnostics: ['missing_observed_history'] };
  model.settings_version = 'new-target-settings';
  const row = { generation_id: 'independent-cutoffs', published_at: '2026-10-22T00:00:00Z', data_classification: 'synthetic', read_model: model };
  const store = new NeonSnapshotStore(async () => [row]);
  const request = new Request(env.APP_ORIGIN + '/api/snapshot', { headers: { Cookie: await token() } });
  const response = await app(() => store.readAccepted())(request, env);
  expect(await response.json()).toEqual({ state: 'ready', snapshot: row });
});

test('every protected API route and static asset rejects unauthenticated, expired, revoked, non-owner, and tampered sessions before reading data or assets', async () => {
  const db: DatabaseState = { sessions: new Map() };
  const initialLogin = await login({}, db);
  const validSession = initialLogin.session!;
  const publicFiles = (await readdir(new URL('./public', import.meta.url))).sort();
  expect(publicFiles.length).toBeGreaterThan(0);

  let touched = 0;
  const touch = () => { touched++; };
  const importStore = new ImportStore(async () => { touch(); return []; });
  const targetsStore = new TargetsStore(async () => { touch(); return []; });
  const application = createApplication({
    authQuery: databaseTransport(db),
    readAccepted: async () => { touch(); return null; },
    readHistory: async () => { touch(); return {}; },
    targets: () => targetsStore,
    handleImports: (request, environment) => { touch(); return handleImports(request, environment, importStore); },
    refresh: async () => { touch(); return { state: 'cached' }; },
    contribution: async () => { touch(); return { state: 'complete' }; },
    cryptoLevels: async () => { touch(); return { state: 'ready' }; },
    cryptoPlans: async () => { touch(); return { state: 'ready' }; },
    cryptoStageReview: async () => { touch(); return { state: 'ready', stages: [] }; },
    cryptoExecutions: async () => { touch(); return { state: 'ready' }; },
  });
  const environment = {
    ...env,
    IMPORTS_ENABLED: 'true',
    ASSETS: { fetch: async () => { touch(); return new Response('private asset'); } },
  };

  db.sessions.set(await tokenHash('non-owner-email-token'), { sub: 'owner-google-sub', email: 'intruder@example.test', expires: Date.now() + 86400000 });
  db.sessions.set(await tokenHash('wrong-sub-token'), { sub: 'intruder-google-sub', email: env.OWNER_EMAIL.toLowerCase(), expires: Date.now() + 86400000 });

  const logoutResponse = await application(new Request(env.APP_ORIGIN + '/auth/logout', {
    method: 'POST',
    headers: { Cookie: validSession, Origin: env.APP_ORIGIN },
  }), environment);
  expect(logoutResponse.status).toBe(303);

  const routes: [string, string][] = [
    ['GET', '/api/snapshot'],
    ['GET', '/api/history?generation_id=g1&period=ALL'],
    ['GET', '/api/targets'],
    ['PUT', '/api/targets'],
    ['GET', '/api/imports'],
    ['POST', '/api/imports'],
    ['POST', '/api/imports/job-1/retry'],
    ['POST', '/api/refresh'],
    ['POST', '/api/contribution'],
    ['GET', '/api/contributions/preview'],
    ['POST', '/api/contributions/preview'],
    ['GET', '/api/exposure'],
    ['POST', '/api/crypto/levels'],
    ['GET', '/api/crypto/plans?coin=BTC-EUR'],
    ['POST', '/api/crypto/plans'],
    ['POST', '/api/crypto/plans/preview'],
    ['POST', '/api/crypto/stages/preview'],
    ['GET', '/api/crypto/executions?coin=BTC-EUR'],
    ['POST', '/api/crypto/executions'],
    ['POST', '/auth/logout'],
    ...publicFiles.map((file): [string, string] => ['GET', '/' + file]),
  ];

  const badCookies: [string, Record<string, string>][] = [
    ['unauthenticated', {}],
    ['empty-session', { Cookie: '__Host-degiro-session=' }],
    ['unknown-token', { Cookie: '__Host-degiro-session=unknown-token' }],
    ['missing-host-prefix', { Cookie: validSession.replace('__Host-', '') }],
    ['duplicate-cookies', { Cookie: `${validSession}; ${validSession}` }],
    ['non-owner-email', { Cookie: '__Host-degiro-session=non-owner-email-token' }],
    ['wrong-google-sub', { Cookie: '__Host-degiro-session=wrong-sub-token' }],
    ['revoked-session', { Cookie: validSession }],
  ];

  for (const [label, cookieHeader] of badCookies) {
    for (const [method, path] of routes) {
      const headers: Record<string, string> = { ...cookieHeader, ...(method === 'GET' ? {} : { Origin: env.APP_ORIGIN }) };
      const response = await application(new Request(env.APP_ORIGIN + path, { method, headers }), environment);
      expect(response.status, `${label} ${method} ${path}`).toBe(401);
      expect(response.headers.get('cache-control'), `${label} ${method} ${path}`).toBe('private, no-store');
      expect(await response.json(), `${label} ${method} ${path}`).toEqual({ error: 'authentication_required' });
    }
  }

  const freshSession = (await login({}, db)).session!;
  vi.useFakeTimers();
  try {
    vi.setSystemTime(Date.now() + 30 * 24 * 60 * 60 * 1000 + 1000);
    for (const [method, path] of routes) {
      const headers: Record<string, string> = { Cookie: freshSession, ...(method === 'GET' ? {} : { Origin: env.APP_ORIGIN }) };
      const response = await application(new Request(env.APP_ORIGIN + path, { method, headers }), environment);
      expect(response.status, `expired ${method} ${path}`).toBe(401);
      expect(response.headers.get('cache-control'), `expired ${method} ${path}`).toBe('private, no-store');
    }
  } finally {
    vi.useRealTimers();
  }
  expect(touched).toBe(0);
});

test('every state-changing API mutation endpoint rejects cross-origin and missing-origin requests with 403', async () => {
  const db: DatabaseState = { sessions: new Map() };
  const session = (await login({}, db)).session!;
  let touched = 0;
  const touch = () => { touched++; };
  const importStore = new ImportStore(async () => { touch(); return []; });
  const targetsStore = new TargetsStore(async () => { touch(); return []; });
  const application = createApplication({
    authQuery: databaseTransport(db),
    readAccepted: async () => { touch(); return null; },
    targets: () => targetsStore,
    handleImports: (request, environment) => handleImports(request, environment, importStore),
    refresh: async () => { touch(); return { state: 'cached' }; },
    contribution: async () => { touch(); return { state: 'complete' }; },
    cryptoLevels: async () => { touch(); return { state: 'ready' }; },
    cryptoPlans: async () => { touch(); return { state: 'ready' }; },
    cryptoStageReview: async () => { touch(); return { state: 'ready', stages: [] }; },
    cryptoExecutions: async () => { touch(); return { state: 'ready' }; },
  });

  const mutations: [string, string][] = [
    ['POST', '/auth/logout'],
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
    ['POST', '/api/snapshot'],
    ['POST', '/api/unknown'],
  ];

  for (const importsEnabled of ['true', 'false']) {
    const environment = {
      ...env,
      IMPORTS_ENABLED: importsEnabled,
      ASSETS: { fetch: async () => { touch(); return new Response('private asset'); } },
    };
    for (const [label, extraHeaders] of [
      ['cross-origin', { Origin: 'https://evil.example' }],
      ['missing-origin', {}],
    ] as const) {
      for (const [method, path] of mutations) {
        const response = await application(new Request(env.APP_ORIGIN + path, {
          method,
          headers: { Cookie: session, 'Content-Type': 'application/json', ...extraHeaders },
          body: '{}',
        }), environment);
        expect(response.status, `${label} imports=${importsEnabled} ${method} ${path}`).toBe(403);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(await response.json()).toEqual({ error: 'origin_rejected' });
      }
    }
  }
  expect(touched).toBe(0);
});

test('alternate, case-variant, encoded, and unknown API or auth routes never fall through to static assets', async () => {
  const db: DatabaseState = { sessions: new Map() };
  const session = (await login({}, db)).session!;
  let assetFetches = 0;
  const application = createApplication({
    authQuery: databaseTransport(db),
    readAccepted: async () => ({ generation_id: 'g1', published_at: '2026-10-22T00:00:00Z', data_classification: 'synthetic', read_model: {} }),
  });
  const environment = {
    ...env,
    ASSETS: {
      fetch: async () => {
        assetFetches++;
        return new Response('SHOULD NEVER BE SERVED ON API OR AUTH PATH', { status: 200 });
      },
    },
  };

  const paths = [
    '/api/contributions/preview',
    '/api/exposure',
    '/api/unknown',
    '/api/snapshot/',
    '/api/targets/',
    '/api/history/',
    '/api/imports/',
    '/api/imports/job-1/retry/',
    '/api',
    '/API/snapshot',
    '/Api/targets',
    '//api/snapshot',
    '///api/history',
    '/%61pi/snapshot',
    '/api/%252e%252e/index.html',
    '/API/..%2findex.html',
    '/api/..%2findex.html',
    '/assets/%2e%2e/api/unknown',
    '/assets/..%2fapi/snapshot',
    '/%ZZ',
    '/auth/unknown',
    '/auth',
    '/AUTH/login',
    '//auth/login',
    '/%61uth/login',
  ];

  for (const path of paths) {
    for (const method of ['GET', 'HEAD']) {
      const unauth = await application(new Request(env.APP_ORIGIN + path, { method }), environment);
      expect(unauth.status, `unauth ${method} ${path}`).toBe(401);
      expect(unauth.headers.get('cache-control')).toBe('private, no-store');

      const auth = await application(new Request(env.APP_ORIGIN + path, { method, headers: { Cookie: session } }), environment);
      expect(auth.status, `auth ${method} ${path}`).toBe(404);
      expect(auth.headers.get('cache-control')).toBe('private, no-store');
      if (method === 'HEAD') expect(await auth.text()).toBe('');
      else expect(await auth.json()).toEqual({ error: 'not_found' });
    }
  }
  expect(assetFetches).toBe(0);

  for (const staticPath of ['/', '/index.html', '/app.js', '/style.css']) {
    const response = await application(new Request(env.APP_ORIGIN + staticPath, { headers: { Cookie: session } }), environment);
    expect(response.status, `static ${staticPath}`).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  }
  expect(assetFetches).toBe(4);
});
