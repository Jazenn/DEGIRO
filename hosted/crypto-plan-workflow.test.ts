// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
// @ts-expect-error deployed browser module
import { cryptoPlanUI } from './public/crypto-plan.js';
import { prepareCryptoPlan } from './crypto-plan';
import { now, snapshot, terms } from './crypto-plan-test-support';

test('owner explicitly previews original quantities then accepts; accepted plan survives new holdings and history loss', async () => {
  document.body.innerHTML='<div id="snapshot"></div><div id="plans"></div>';
  Object.assign(document.querySelector('#snapshot')!, {acceptedSnapshot:structuredClone(snapshot)});
  const root = document.querySelector('#plans')!;
  const acceptedEvent=vi.fn(); document.addEventListener('crypto-plan-accepted',acceptedEvent);
  let saved: any = null, failRead=false;
  const cleanup = cryptoPlanUI(root, async (url: string, init: RequestInit) => {
    if (init.method === 'GET') return Response.json(failRead ? {} : {version:'0',plan:url.includes('BTC-EUR')?saved:null,terms}, {status:failRead?503:200});
    const payload=JSON.parse(String(init.body));
    const plan=prepareCryptoPlan(snapshot,terms,payload,now,{});
    if (!url.endsWith('/preview')) saved=plan;
    return Response.json({state:url.endsWith('/preview')?'preview':'accepted',version:'1',plan});
  },()=>Date.parse(now));
  await vi.waitFor(()=>expect(root.textContent).toContain('Reviewed sale quantity rules'));
  const form=root.querySelector('form')!;
  expect(form.querySelector<HTMLInputElement>('[name=core]')!.value).toBe('');
  expect(form.querySelector<HTMLInputElement>('[name=share-1]')!.value).toBe('');
  document.dispatchEvent(new CustomEvent('crypto-levels-preview',{detail:{coin:'BTC-EUR',state:'ready',market_version:'market1',valid_until:'2026-10-24T00:00:00Z',templates:{purchase:['35','20','10'],sale:['75','90','95']},sale:[{price_eur:'100'},{price_eur:'200'},{price_eur:'300'}]}}));
  const buttons=()=>Array.from(form.querySelectorAll('button'));
  buttons().find(button=>button.textContent==='Copy reviewed suggested sale levels')!.click();
  for(const [name,value] of [['core','0.2'],['share-1','50'],['share-2','30'],['share-3','20']]) {
    const field=form.querySelector<HTMLInputElement>(`[name=${name}]`)!;field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));
  }
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await vi.waitFor(()=>expect(root.textContent).toContain('Rounding residual retained: 0.11'));
  const accept=buttons().find(button=>button.textContent==='Accept reviewed plan')!;
  expect(accept.disabled).toBe(true);
  const review=form.querySelector<HTMLInputElement>('[name=review]')!;review.checked=true;review.dispatchEvent(new Event('input',{bubbles:true}));
  expect(accept.disabled).toBe(false);accept.click();
  await vi.waitFor(()=>expect(root.textContent).toContain('Plan accepted and saved across devices'));
  expect(acceptedEvent).toHaveBeenCalledOnce();
  document.dispatchEvent(new CustomEvent('accepted-snapshot',{detail:{...snapshot,generation_id:'new-purchase'}}));
  document.dispatchEvent(new CustomEvent('crypto-levels-preview',{detail:{coin:'BTC-EUR',state:'paused',market_version:'missing'}}));
  expect(root.textContent).toContain('Stage 1: 0.4 units');
  expect(root.textContent).toContain('Accepted levels and quantities stay fixed');
  failRead=true;root.querySelector<HTMLButtonElement>('button')!.click();
  await vi.waitFor(()=>expect(root.textContent).toContain('Accepted-plan read failed'));
  expect(root.textContent).toContain('Stage 1: 0.4 units');
  cleanup();
  document.removeEventListener('crypto-plan-accepted',acceptedEvent);
});

const ethTerms = {
  ...terms,
  coin: 'ETH-EUR',
  asset_id: 'direct-eth',
  symbol: 'ETH-EUR',
};

function dualCoinSnapshot() {
  const value = structuredClone(snapshot);
  value.read_model.ledger.positions.push({
    broker_asset_id: 'direct-eth',
    symbol: 'ETH-EUR',
    asset_kind: 'Cryptocurrency',
    quantity: '2.5',
    cost_coverage: 'verified_complete',
  });
  return value;
}

function sectionFor(root: Element, coin: string) {
  return root.querySelector(`section[aria-label="${coin} Accepted Crypto Plan"]`)!;
}

function fillCoinForm(section: Element, entries: Array<[string, string]>) {
  for (const [name, value] of entries) {
    const field = section.querySelector<HTMLInputElement>(`[name=${name}]`)!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

test('BTC-EUR and ETH-EUR forms stay independent with empty personal defaults', async () => {
  document.body.innerHTML = '<div id="snapshot"></div><div id="plans"></div>';
  const current = dualCoinSnapshot();
  Object.assign(document.querySelector('#snapshot')!, { acceptedSnapshot: current });
  const root = document.querySelector('#plans')!;
  const saved = new Map<string, { version: string; plan: any; history: any[] }>([
    ['BTC-EUR', { version: '0', plan: null, history: [] }],
    ['ETH-EUR', { version: '0', plan: null, history: [] }],
  ]);
  const coinTerms = new Map([['BTC-EUR', terms], ['ETH-EUR', ethTerms]]);
  const cleanup = cryptoPlanUI(root, async (url: string, init: RequestInit) => {
    if (init.method === 'GET') {
      const coin = new URL(url, 'https://app.test').searchParams.get('coin')!;
      const row = saved.get(coin)!;
      return Response.json({ version: row.version, plan: row.plan, history: row.history, terms: coinTerms.get(coin) });
    }
    const payload = JSON.parse(String(init.body));
    const coinTerm = coinTerms.get(payload.coin)!;
    const plan = prepareCryptoPlan(current, coinTerm, payload, now, {});
    if (url.endsWith('/preview')) return Response.json({ state: 'preview', coin: payload.coin, plan });
    const row = saved.get(payload.coin)!;
    row.version = String(Number(row.version) + 1);
    row.plan = plan;
    row.history = [...row.history, plan];
    return Response.json({ state: 'accepted', coin: payload.coin, version: row.version, plan });
  }, () => Date.parse(now));

  try {
    const btc = sectionFor(root, 'BTC-EUR');
    const eth = sectionFor(root, 'ETH-EUR');
    await vi.waitFor(() => {
      expect(btc.textContent).toContain('Reviewed sale quantity rules');
      expect(eth.textContent).toContain('Reviewed sale quantity rules');
    });

    for (const section of [btc, eth]) {
      for (const name of ['core', 'share-1', 'share-2', 'share-3', 'level-1', 'level-2', 'level-3']) {
        expect(section.querySelector<HTMLInputElement>(`[name=${name}]`)!.value).toBe('');
      }
      expect(section.textContent).toContain('No accepted plan recorded.');
      expect(section.textContent).toContain('No personal core or stage allocation has been selected automatically.');
    }

    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: { coin: 'BTC-EUR', state: 'ready', market_version: 'm-btc', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '100' }, { price_eur: '200' }, { price_eur: '300' }] },
    }));
    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: { coin: 'ETH-EUR', state: 'ready', market_version: 'm-eth', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '1500' }, { price_eur: '2000' }, { price_eur: '2500' }] },
    }));

    Array.from(btc.querySelectorAll('button')).find(b => b.textContent === 'Copy reviewed suggested sale levels')!.click();
    fillCoinForm(btc, [['core', '0.2'], ['share-1', '50'], ['share-2', '30'], ['share-3', '20']]);
    btc.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(btc.textContent).toContain('Rounding residual retained: 0.11'));
    const btcReview = btc.querySelector<HTMLInputElement>('[name=review]')!;
    btcReview.checked = true;
    btcReview.dispatchEvent(new Event('input', { bubbles: true }));
    Array.from(btc.querySelectorAll('button')).find(b => b.textContent === 'Accept reviewed plan')!.click();
    await vi.waitFor(() => expect(btc.textContent).toContain('Plan accepted and saved across devices'));

    expect(btc.textContent).toContain('Retained core 0.2; original tactical quantity 0.81');
    expect(btc.textContent).toContain('Stage 1: 0.4 units');
    expect(eth.textContent).toContain('No accepted plan recorded.');
    expect(eth.textContent).toContain('No personal core or stage allocation has been selected automatically.');
    for (const name of ['core', 'share-1', 'share-2', 'share-3', 'level-1', 'level-2', 'level-3']) {
      const input = eth.querySelector<HTMLInputElement>(`[name=${name}]`)!;
      expect(input.value).toBe('');
      expect(input.disabled).toBe(false);
    }

    Array.from(eth.querySelectorAll('button')).find(b => b.textContent === 'Copy reviewed suggested sale levels')!.click();
    fillCoinForm(eth, [['core', '0.5'], ['share-1', '40'], ['share-2', '35'], ['share-3', '25']]);
    eth.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(eth.textContent).toContain('Stage 1: 0.8 units'));
    const ethReview = eth.querySelector<HTMLInputElement>('[name=review]')!;
    ethReview.checked = true;
    ethReview.dispatchEvent(new Event('input', { bubbles: true }));
    Array.from(eth.querySelectorAll('button')).find(b => b.textContent === 'Accept reviewed plan')!.click();
    await vi.waitFor(() => expect(eth.textContent).toContain('Plan accepted and saved across devices'));

    expect(eth.textContent).toContain('Retained core 0.5; original tactical quantity 2; original holdings 2.5.');
    expect(eth.textContent).toContain('Stage 1: 0.8 units');
    expect(eth.textContent).toContain('Stage 2: 0.7 units');
    expect(eth.textContent).toContain('Stage 3: 0.5 units');
    expect(btc.textContent).toContain('Retained core 0.2; original tactical quantity 0.81; original holdings 1.01.');
    expect(btc.textContent).toContain('Stage 1: 0.4 units');
  } finally {
    cleanup();
  }
});

test('suggestion drift highlights exact signed EUR differences and flags review while accepted plan stays fixed', async () => {
  document.body.innerHTML = '<div id="snapshot"></div><div id="plans"></div>';
  Object.assign(document.querySelector('#snapshot')!, { acceptedSnapshot: structuredClone(snapshot) });
  const root = document.querySelector('#plans')!;
  const acceptedPlan = prepareCryptoPlan(snapshot, terms, {
    coin: 'BTC-EUR', operation_id: 'operation-123', expected_version: '0', generation_id: 'g1',
    market_version: 'market1', terms_revision: 'sale1',
    templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
    core_quantity: '0.2', proportions: ['50', '30', '20'], levels_eur: ['100.1', '200', '300'],
  }, now, {});

  const cleanup = cryptoPlanUI(root, async (url: string) => {
    if (url.includes('BTC-EUR')) return Response.json({ version: '1', plan: acceptedPlan, history: [acceptedPlan], terms });
    return Response.json({ version: '0', plan: null, history: [], terms: ethTerms });
  }, () => Date.parse(now));

  try {
    const btc = sectionFor(root, 'BTC-EUR');
    await vi.waitFor(() => expect(btc.textContent).toContain('Plan plan-operation-123'));

    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: { coin: 'BTC-EUR', state: 'ready', market_version: 'market1', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '100.1' }, { price_eur: '200' }, { price_eur: '300' }] },
    }));
    expect(btc.textContent).toContain('Stage 1: accepted EUR 100.1; latest suggested EUR 100.1 (matches accepted)');
    expect(btc.textContent).toContain('Stage 2: accepted EUR 200; latest suggested EUR 200 (matches accepted)');
    expect(btc.textContent).toContain('Stage 3: accepted EUR 300; latest suggested EUR 300 (matches accepted)');
    expect(btc.textContent).toContain('Accepted levels and quantities stay fixed.');
    expect(btc.textContent).not.toContain('Differences from accepted levels flagged for review');

    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: { coin: 'BTC-EUR', state: 'ready', market_version: 'market2', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '100.3' }, { price_eur: '174.5' }, { price_eur: '300' }] },
    }));
    expect(btc.textContent).toContain('Stage 1: accepted EUR 100.1; latest suggested EUR 100.3 (+EUR 0.2)');
    expect(btc.textContent).toContain('Stage 2: accepted EUR 200; latest suggested EUR 174.5 (-EUR 25.5)');
    expect(btc.textContent).toContain('Stage 3: accepted EUR 300; latest suggested EUR 300 (matches accepted)');
    expect(btc.textContent).toContain('Differences from accepted levels flagged for review. Accepted levels and quantities stay fixed unless you explicitly review a replacement.');
    expect(btc.textContent).toContain('Stage 1: 0.4 units (50% of original tactical quantity), level EUR 100.1.');
    expect(btc.textContent).toContain('Stage 2: 0.2 units (30% of original tactical quantity), level EUR 200.');
    expect(btc.textContent).toContain('Stage 3: 0.1 units (20% of original tactical quantity), level EUR 300.');

    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: { coin: 'BTC-EUR', state: 'paused', market_version: 'market3', valid_until: '2026-10-24T00:00:00Z', sale: [] },
    }));
    expect(btc.textContent).toContain('Latest suggestions unavailable. Accepted levels and quantities stay fixed.');
    expect(btc.textContent).not.toContain('Differences from accepted levels flagged for review');
  } finally {
    cleanup();
  }
});

test('new purchase updates displayed holding without resizing original tactical quantity or accepted stages', async () => {
  document.body.innerHTML = '<div id="snapshot"></div><div id="plans"></div>';
  Object.assign(document.querySelector('#snapshot')!, { acceptedSnapshot: structuredClone(snapshot) });
  const root = document.querySelector('#plans')!;
  const acceptedPlan = prepareCryptoPlan(snapshot, terms, {
    coin: 'BTC-EUR', operation_id: 'operation-123', expected_version: '0', generation_id: 'g1',
    market_version: 'market1', terms_revision: 'sale1',
    templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
    core_quantity: '0.2', proportions: ['50', '30', '20'], levels_eur: ['100', '200', '300'],
  }, now, {});

  const cleanup = cryptoPlanUI(root, async (url: string) => {
    if (url.includes('BTC-EUR')) return Response.json({ version: '1', plan: acceptedPlan, history: [acceptedPlan], terms });
    return Response.json({ version: '0', plan: null, history: [], terms: ethTerms });
  }, () => Date.parse(now));

  try {
    const btc = sectionFor(root, 'BTC-EUR');
    await vi.waitFor(() => expect(btc.textContent).toContain('Current recorded holding: 1.01 BTC-EUR units (broker Asset direct-btc).'));

    const increased = structuredClone(snapshot);
    increased.generation_id = 'g2-new-purchase';
    increased.read_model.ledger.positions[0].quantity = '2.5';
    document.dispatchEvent(new CustomEvent('accepted-snapshot', { detail: increased }));

    expect(btc.textContent).toContain('Current recorded holding: 2.5 BTC-EUR units (broker Asset direct-btc).');
    expect(btc.textContent).toContain('Retained core 0.2; original tactical quantity 0.81; original holdings 1.01.');
    expect(btc.textContent).toContain('Stage 1: 0.4 units');
    expect(btc.textContent).toContain('Stage 2: 0.2 units');
    expect(btc.textContent).toContain('Stage 3: 0.1 units');
    expect(btc.textContent).toContain('Rounding residual retained: 0.11 units.');
  } finally {
    cleanup();
  }
});

test('stale-edit 409 conflict shows conflict guidance and reload restores the shared other-device plan', async () => {
  document.body.innerHTML = '<div id="snapshot"></div><div id="plans"></div>';
  Object.assign(document.querySelector('#snapshot')!, { acceptedSnapshot: structuredClone(snapshot) });
  const root = document.querySelector('#plans')!;
  const acceptedEvent = vi.fn();
  document.addEventListener('crypto-plan-accepted', acceptedEvent);

  const otherDevicePlan = prepareCryptoPlan(snapshot, terms, {
    coin: 'BTC-EUR', operation_id: 'other-device-1', expected_version: '0', generation_id: 'g1',
    market_version: 'market1', terms_revision: 'sale1',
    templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
    core_quantity: '0.4', proportions: ['50', '30', '20'], levels_eur: ['100', '200', '300'],
  }, now, {});
  let sharedBtc: { version: string; plan: any; history: any[] } = { version: '0', plan: null, history: [] };

  const cleanup = cryptoPlanUI(root, async (url: string, init: RequestInit) => {
    if (init.method === 'GET') {
      if (url.includes('BTC-EUR')) return Response.json({ ...sharedBtc, terms });
      return Response.json({ version: '0', plan: null, history: [], terms: ethTerms });
    }
    const payload = JSON.parse(String(init.body));
    if (url.endsWith('/preview')) {
      return Response.json({ state: 'preview', coin: payload.coin, plan: prepareCryptoPlan(snapshot, terms, payload, now, {}) });
    }
    sharedBtc = { version: '1', plan: otherDevicePlan, history: [otherDevicePlan] };
    return Response.json({ state: 'conflict', reason: 'snapshot_or_plan_changed', version: '1' }, { status: 409 });
  }, () => Date.parse(now));

  try {
    const btc = sectionFor(root, 'BTC-EUR');
    await vi.waitFor(() => expect(btc.textContent).toContain('Reviewed sale quantity rules'));
    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: { coin: 'BTC-EUR', state: 'ready', market_version: 'market1', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '100' }, { price_eur: '200' }, { price_eur: '300' }] },
    }));
    Array.from(btc.querySelectorAll('button')).find(b => b.textContent === 'Copy reviewed suggested sale levels')!.click();
    fillCoinForm(btc, [['core', '0.2'], ['share-1', '50'], ['share-2', '30'], ['share-3', '20']]);
    btc.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(btc.textContent).toContain('Rounding residual retained: 0.11'));

    const review = btc.querySelector<HTMLInputElement>('[name=review]')!;
    review.checked = true;
    review.dispatchEvent(new Event('input', { bubbles: true }));
    Array.from(btc.querySelectorAll('button')).find(b => b.textContent === 'Accept reviewed plan')!.click();

    await vi.waitFor(() => expect(btc.textContent).toContain('Holdings or the accepted plan changed; reload and review'));
    expect(btc.textContent).toContain('Reload shared state after a conflict');
    expect(acceptedEvent).not.toHaveBeenCalled();
    expect(btc.textContent).toContain('No accepted plan recorded.');

    Array.from(root.querySelectorAll('button')).find(b => b.textContent === 'Reload accepted plans')!.click();
    await vi.waitFor(() => expect(btc.textContent).toContain('Plan plan-other-device-1'));
    expect(btc.textContent).toContain('Retained core 0.4; original tactical quantity 0.61; original holdings 1.01.');
    expect(btc.textContent).toContain('Stage 1: 0.3 units');
    expect(btc.textContent).toContain('Accepted plan loaded. Acceptance is not execution.');
    expect(btc.textContent).not.toContain('Review original quantities');
  } finally {
    cleanup();
    document.removeEventListener('crypto-plan-accepted', acceptedEvent);
  }
});

test('crypto-levels-invalidated clears stale suggestion diffs and active draft previews while preserving accepted plans', async () => {
  document.body.innerHTML = '<div id="snapshot"></div><div id="crypto-levels"></div><div id="plans"></div>';
  const current = dualCoinSnapshot();
  Object.assign(document.querySelector('#snapshot')!, { acceptedSnapshot: current });
  const root = document.querySelector('#plans')!;
  const levelsRoot = document.querySelector('#crypto-levels')!;
  const btcPlan = prepareCryptoPlan(current, terms, {
    coin: 'BTC-EUR', operation_id: 'operation-123', expected_version: '0', generation_id: 'g1',
    market_version: 'market1', terms_revision: 'sale1',
    templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
    core_quantity: '0.2', proportions: ['50', '30', '20'], levels_eur: ['100.1', '200', '300'],
  }, now, {});
  const ethPlan = prepareCryptoPlan(current, ethTerms, {
    coin: 'ETH-EUR', operation_id: 'operation-eth-1', expected_version: '0', generation_id: 'g1',
    market_version: 'market-eth-1', terms_revision: 'sale1',
    templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
    core_quantity: '0.5', proportions: ['40', '35', '25'], levels_eur: ['1500', '2000', '2500'],
  }, now, {});

  const cleanup = cryptoPlanUI(root, async (url: string, init?: RequestInit) => {
    if (url.includes('/api/crypto/executions')) {
      return Response.json({ version: '1', plan: btcPlan });
    }
    if (url.endsWith('/preview')) {
      const payload = JSON.parse(String(init?.body));
      const coinTerms = payload.coin === 'BTC-EUR' ? terms : ethTerms;
      return Response.json({ state: 'preview', coin: payload.coin, plan: prepareCryptoPlan(current, coinTerms, payload, now, {}) });
    }
    if (url.includes('BTC-EUR')) return Response.json({ version: '1', plan: btcPlan, history: [btcPlan], terms });
    return Response.json({ version: '1', plan: ethPlan, history: [ethPlan], terms: ethTerms });
  }, () => Date.parse(now));

  try {
    const btc = sectionFor(root, 'BTC-EUR');
    const eth = sectionFor(root, 'ETH-EUR');
    await vi.waitFor(() => {
      expect(btc.textContent).toContain('Plan plan-operation-123');
      expect(eth.textContent).toContain('Plan plan-operation-eth-1');
    });

    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: {
        coin: 'BTC-EUR', state: 'ready', market_version: 'market2', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '100.3' }, { price_eur: '174.5' }, { price_eur: '300' }],
      },
    }));
    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: {
        coin: 'ETH-EUR', state: 'ready', market_version: 'market-eth-2', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '1500' }, { price_eur: '2000' }, { price_eur: '2500' }],
      },
    }));

    expect(btc.textContent).toContain('Stage 1: accepted EUR 100.1; latest suggested EUR 100.3 (+EUR 0.2)');
    expect(btc.textContent).toContain('Differences from accepted levels flagged for review');
    expect(eth.textContent).toContain('Stage 1: accepted EUR 1500; latest suggested EUR 1500 (matches accepted)');

    levelsRoot.dispatchEvent(new CustomEvent('crypto-levels-invalidated', { bubbles: true, detail: { coin: 'BTC-EUR' } }));

    expect(btc.textContent).toContain('Latest suggestions unavailable. Accepted levels and quantities stay fixed.');
    expect(btc.textContent).not.toContain('Differences from accepted levels flagged for review');
    expect(btc.textContent).not.toContain('latest suggested EUR');
    expect(btc.textContent).toContain('Plan plan-operation-123');
    expect(btc.textContent).toContain('Stage 1: 0.4 units (50% of original tactical quantity), level EUR 100.1.');
    expect(eth.textContent).toContain('Stage 1: accepted EUR 1500; latest suggested EUR 1500 (matches accepted)');

    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: {
        coin: 'BTC-EUR', state: 'ready', market_version: 'market3', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '105' }, { price_eur: '205' }, { price_eur: '305' }],
      },
    }));
    Array.from(btc.querySelectorAll('button')).find(b => b.textContent === 'Review replacement')!.click();
    await vi.waitFor(() => expect(btc.querySelector<HTMLInputElement>('[name=replacement-reason]')!.hidden).toBe(false));
    fillCoinForm(btc, [['replacement-reason', 'Reviewed updated replacement threshold']]);
    btc.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(btc.textContent).toContain('Review original quantities'));
    const review = btc.querySelector<HTMLInputElement>('[name=review]')!;
    review.checked = true;
    review.dispatchEvent(new Event('input', { bubbles: true }));
    const accept = Array.from(btc.querySelectorAll('button')).find(b => b.textContent === 'Accept reviewed plan')!;
    expect(accept.disabled).toBe(false);

    document.dispatchEvent(new CustomEvent('crypto-levels-invalidated', { detail: { coin: 'BTC-EUR' } }));
    expect(accept.disabled).toBe(true);
    expect(review.checked).toBe(false);
    expect(btc.textContent).not.toContain('Review original quantities');
    expect(btc.textContent).toContain('Latest suggestions unavailable. Accepted levels and quantities stay fixed.');
    expect(btc.textContent).toContain('Plan plan-operation-123');

    document.dispatchEvent(new CustomEvent('crypto-levels-preview', {
      detail: {
        coin: 'BTC-EUR', state: 'ready', market_version: 'market4', valid_until: '2026-10-24T00:00:00Z',
        templates: { purchase: ['35', '20', '10'], sale: ['75', '90', '95'] },
        sale: [{ price_eur: '105' }, { price_eur: '205' }, { price_eur: '305' }],
      },
    }));
    expect(btc.textContent).toContain('Differences from accepted levels flagged for review');
    cleanup();
    document.dispatchEvent(new CustomEvent('crypto-levels-invalidated', { detail: { coin: 'BTC-EUR' } }));
    expect(btc.textContent).toContain('Differences from accepted levels flagged for review');
  } finally {
    cleanup();
  }
});
