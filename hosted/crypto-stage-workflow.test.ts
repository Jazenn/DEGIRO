// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
// @ts-expect-error deployed browser module
import { cryptoStageUI } from './public/crypto-stage.js';
import { previewStageReview, type StageContext } from './crypto-stage-store';

const nowIso = '2026-10-23T12:00:00Z';

function makeContext(overrides: {
  price?: string;
  observedAt?: unknown;
  quantity?: string;
  core?: string;
  stages?: Array<{ stage_id: string; quantity: string; level_eur: string; state: string }>;
  breakpoints?: Array<{ quantity: string; cost_eur: string }>;
  retainedCost?: string;
  fixedFee?: string;
  feeRatePct?: string;
  spreadPct?: string;
  hasPlan?: boolean;
  hasFees?: boolean;
  hasProjection?: boolean;
} = {}): StageContext {
  const quantity = overrides.quantity ?? '1';
  const breakpoints = overrides.breakpoints ?? [{ quantity: '0', cost_eur: '0' }, { quantity, cost_eur: overrides.retainedCost ?? '40000' }];
  const retainedCost = overrides.retainedCost ?? breakpoints[breakpoints.length - 1].cost_eur;
  return {
    snapshot: {
      generation_id: 'g1',
      read_model: {
        ledger_version: 'ledger1',
        settings_version: 'financial1',
        ledger_cutoff: nowIso,
        calculation_version: 'decimal-accounting-v1',
        ledger: {
          positions: [{
            broker_asset_id: 'btc',
            symbol: 'BTC-EUR',
            asset_kind: 'Cryptocurrency',
            quantity,
            retained_cost_eur: retainedCost,
            cost_coverage: 'verified_complete',
          }],
        },
        observed_prices: {
          'BTC-EUR': {
            price_eur: overrides.price ?? '118000',
            observed_at: 'observedAt' in overrides ? overrides.observedAt : '2026-10-23T11:59:00Z',
            provider: 'synthetic quote',
            currency: 'EUR',
            adjustment_basis: 'unadjusted',
          },
        },
        disposal_cost_projections: overrides.hasProjection === false ? {} : {
          btc: {
            schema_version: 'bounded-disposal-curve-v1',
            broker_asset_id: 'btc',
            ledger_version: 'ledger1',
            financial_settings_version: 'financial1',
            ledger_cutoff: nowIso,
            cutoff_eligible: true,
            calculation_version: 'decimal-accounting-v1',
            state: 'available',
            cost_coverage: 'verified_complete',
            quantity_limit: quantity,
            maximum_hypothetical_disposals: '3',
            precision_policy: 'canonical40-consumer80-outward-bound-v1',
            absolute_error_bound_eur: '1E-30',
            breakpoints,
          },
        },
      },
    },
    state: {
      version: overrides.hasPlan === false ? '0' : '1',
      plan: overrides.hasPlan === false ? null : {
        plan_id: 'plan1',
        coin: 'BTC-EUR',
        asset_id: 'btc',
        symbol: 'BTC-EUR',
        state: 'accepted',
        held_quantity_at_acceptance: quantity,
        core_quantity: overrides.core ?? '0.4',
        terms_revision: 'quantity1',
        quantity_terms_revision: 'quantum1',
        stages: overrides.stages ?? [
          { stage_id: 'plan1:1', quantity: '0.2', level_eur: '100000', state: 'unfinished' },
          { stage_id: 'plan1:2', quantity: '0.2', level_eur: '115000', state: 'unfinished' },
          { stage_id: 'plan1:3', quantity: '0.2', level_eur: '125000', state: 'unfinished' },
        ],
      },
    },
    fees: overrides.hasFees === false ? null : {
      asset_id: 'btc',
      revision: 'fee1',
      permission_revision: 'quantity1',
      quantity_terms_revision: 'quantum1',
      fixed_fee_eur: overrides.fixedFee ?? '5',
      fee_rate_pct: overrides.feeRatePct ?? '0.1',
      minimum_fee_eur: '0',
      spread_allowance_pct: overrides.spreadPct ?? '0.05',
      fee_status: 'known',
      all_costs_reviewed: true,
      evidence: 'reviewed all sale charges',
      spread_evidence: 'reviewed spread allowance',
      valid_from: '2026-01-01T00:00:00Z',
      valid_until: '2027-01-01T00:00:00Z',
      permission_valid_from: '2026-01-01T00:00:00Z',
      permission_valid_until: '2027-01-01T00:00:00Z',
      quantity_valid_from: '2026-01-01T00:00:00Z',
      quantity_valid_until: '2027-01-01T00:00:00Z',
    },
  };
}

function setupDom(planText = 'Saved plan remains') {
  document.body.innerHTML = `<div id="snapshot"></div><div id="crypto-plan">${planText}</div><div id="stages"></div>`;
  const snapshotNode = document.querySelector('#snapshot') as HTMLElement & { acceptedSnapshot?: { generation_id: string } };
  snapshotNode.acceptedSnapshot = { generation_id: 'g1' };
  return document.querySelector('#stages')!;
}

test('all reached stages use current proceeds and expire without altering the accepted plan', async () => {
  vi.useFakeTimers();
  const now = Date.parse('2026-10-23T12:00:00Z'); vi.setSystemTime(now);
  document.body.innerHTML='<div id="snapshot"></div><div id="crypto-plan">Saved plan remains</div><div id="stages"></div>';
  const request=vi.fn(async (_url: string, init: RequestInit)=>{
    const {coin}=JSON.parse(String(init.body));
    return Response.json(coin==='ETH-EUR' ? {coin,state:'unavailable',reason:'accepted_plan_required',stages:[]} : {
      coin,state:'ready',plan_id:'plan1',quote:{price_eur:'118000',observed_at:'2026-10-23T11:59:00Z',provider:'synthetic'},
      quote_eligible_until:'2026-10-23T12:04:00Z',review_eligible_until:'2026-10-23T12:02:00Z',available_tactical_quantity:'0.3',pending_quantity:'0',
      stages:[{stage_id:'plan1:1',level_eur:'100000',quantity:'0.1',gross_proceeds_eur:'11800',profit_status:'estimated_profit_verified_inputs',estimated_gain_eur:'15.00',gain_lower_eur:'14.99',gain_upper_eur:'15.01',net_proceeds_lower_eur:'11795',net_proceeds_upper_eur:'11795.01',canonical_cost_lower_eur:'11780',canonical_cost_upper_eur:'11780.01'},
        {stage_id:'plan1:2',level_eur:'115000',quantity:'0.1',gross_proceeds_eur:'11800',profit_status:'profit_unverified',estimated_gain_eur:null,diagnostic:'reviewed_all_in_sale_fees_required'}]});
  });
  const root=document.querySelector('#stages')!;
  const cleanup=cryptoStageUI(root,request);
  await vi.advanceTimersByTimeAsync(0);
  expect(root.textContent).toContain('plan1:1'); expect(root.textContent).toContain('plan1:2');
  expect(root.textContent).toContain('11800'); expect(root.textContent).toContain('Profit unverified');
  expect(root.textContent).toContain('15.00'); expect(root.querySelectorAll('a[href="#contribution"]')).toHaveLength(1);
  expect(root.querySelectorAll('button')).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(120001);
  expect(root.textContent).toContain('Current review expired'); expect(root.textContent).not.toContain('plan1:1');
  expect(document.querySelector('#crypto-plan')!.textContent).toBe('Saved plan remains');
  expect(request).toHaveBeenCalledTimes(2);
  cleanup(); vi.useRealTimers();
});

test('recording an actual execution reloads current stage prompts without polling', async () => {
  document.body.innerHTML='<div id="stages"></div>';
  const request=vi.fn(async ()=>Response.json({state:'review',reason:'stage_quantity_reconciliation_required',stages:[]}));
  const cleanup=cryptoStageUI(document.querySelector('#stages')!,request);
  await vi.waitFor(()=>expect(request).toHaveBeenCalledTimes(2));
  document.dispatchEvent(new CustomEvent('crypto-execution-updated',{detail:{coin:'BTC-EUR'}}));
  await vi.waitFor(()=>expect(request).toHaveBeenCalledTimes(4));
  cleanup();
});

test('rounding-boundary estimates never receive a verified-profit label', async () => {
  vi.useFakeTimers(); vi.setSystemTime(Date.parse('2026-10-23T12:00:00Z'));
  document.body.innerHTML='<div id="stages"></div>';
  const request=async (_url:string,init:RequestInit)=>{
    const {coin}=JSON.parse(String(init.body));
    return Response.json(coin==='ETH-EUR'?{state:'unavailable',stages:[]}:{state:'ready',
      quote:{price_eur:'500',observed_at:'2026-10-23T11:59:00Z',provider:'synthetic'},quote_eligible_until:'2026-10-23T12:04:00Z',
      available_tactical_quantity:'1',pending_quantity:'0',stages:[{stage_id:'boundary',quantity:'1',level_eur:'400',gross_proceeds_eur:'500',
        estimated_gain_eur:'0.00',gain_lower_eur:'-0.01',gain_upper_eur:'0.01',profit_status:'profit_unverified_rounding_boundary'}]});
  };
  const root=document.querySelector('#stages')!;
  const cleanup=cryptoStageUI(root,request);
  await vi.advanceTimersByTimeAsync(0);
  expect(root.textContent).toContain('Profit unverified');
  expect(root.textContent).not.toContain('Estimated profit with verified inputs');
  cleanup();vi.useRealTimers();
});

test('crypto-plan-accepted reviews already-reached stages at EUR118,000 and shows fee, spread, and ETF destination without recording execution', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(nowIso));
  let cleanup: (() => void) | undefined;
  try {
    let current = makeContext({ hasPlan: false });
    const reader = { read: async (coin: string) => coin === 'BTC-EUR' ? current : { snapshot: current.snapshot, state: { version: '0', plan: null }, fees: null } };
    const request = vi.fn(async (_url: string, init: RequestInit) => Response.json(await previewStageReview(JSON.parse(String(init.body)), reader, nowIso)));
    const root = setupDom();
    cleanup = cryptoStageUI(root, request, () => Date.parse(nowIso));
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    expect(root.textContent).toContain('Accept a reviewed plan to see its reached unfinished stages.');

    current = makeContext();
    document.dispatchEvent(new CustomEvent('crypto-plan-accepted', { detail: { coin: 'BTC-EUR', plan_id: 'plan1' } }));
    await vi.advanceTimersByTimeAsync(0);

    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls.every(([url]) => url === '/api/crypto/stages/preview')).toBe(true);
    expect(current.state.plan.stages.every((stage: { state: string }) => stage.state === 'unfinished')).toBe(true);
    expect(root.textContent).toContain('plan1:1');
    expect(root.textContent).toContain('plan1:2');
    expect(root.textContent).not.toContain('plan1:3');
    expect(root.textContent).toContain('accepted level EUR 100000');
    expect(root.textContent).toContain('accepted level EUR 115000');
    expect(root.textContent).toContain('estimated gross proceeds at the current reference price EUR 23600');
    expect(root.textContent).toContain('Estimated sale fee EUR 28.6; spread allowance EUR 11.8.');
    expect(root.textContent).toContain('Review manually executed net proceeds for ETF contribution planning; no sale or contribution is executed.');
  } finally {
    cleanup?.();
    vi.useRealTimers();
  }
});

test('mandatory net gain, loss, and unverified profit examples render accurately in the visible UI', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(nowIso));
  let cleanup: (() => void) | undefined;
  try {
    let current = makeContext({
      price: '500',
      quantity: '2',
      core: '0.5',
      stages: [{ stage_id: 'plan1:1', quantity: '1', level_eur: '400', state: 'unfinished' }],
      breakpoints: [{ quantity: '0', cost_eur: '0' }, { quantity: '1', cost_eur: '480' }, { quantity: '2', cost_eur: '960' }],
      fixedFee: '5',
      feeRatePct: '0',
      spreadPct: '0',
    });
    const reader = { read: async (coin: string) => coin === 'BTC-EUR' ? current : { snapshot: current.snapshot, state: { version: '0', plan: null }, fees: null } };
    const request = vi.fn(async (_url: string, init: RequestInit) => Response.json(await previewStageReview(JSON.parse(String(init.body)), reader, nowIso)));
    const root = setupDom();
    cleanup = cryptoStageUI(root, request, () => Date.parse(nowIso));
    await vi.advanceTimersByTimeAsync(0);

    expect(root.textContent).toContain('Estimated profit with verified inputs: EUR 15.00');
    expect(root.textContent).toContain('Estimated sale fee EUR 5; spread allowance EUR 0.');

    current = makeContext({
      price: '500',
      quantity: '2',
      core: '0.5',
      stages: [{ stage_id: 'plan1:1', quantity: '1', level_eur: '400', state: 'unfinished' }],
      breakpoints: [{ quantity: '0', cost_eur: '0' }, { quantity: '1', cost_eur: '520' }, { quantity: '2', cost_eur: '1040' }],
      fixedFee: '5',
      feeRatePct: '0',
      spreadPct: '0',
    });
    (root.querySelector('button') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);

    expect(root.textContent).toContain('Estimated loss: EUR -25.00');
    expect(root.textContent).not.toContain('Estimated profit with verified inputs');

    current = makeContext({
      price: '500',
      quantity: '2',
      core: '0.5',
      stages: [{ stage_id: 'plan1:1', quantity: '1', level_eur: '400', state: 'unfinished' }],
      breakpoints: [{ quantity: '0', cost_eur: '0' }, { quantity: '1', cost_eur: '480' }, { quantity: '2', cost_eur: '960' }],
      hasFees: false,
    });
    (root.querySelector('button') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);

    expect(root.textContent).toContain('Profit unverified');
    expect(root.textContent).not.toContain('Estimated profit with verified inputs');
    expect(root.textContent).not.toContain('Estimated loss');

    current = makeContext({
      price: '500',
      quantity: '2',
      core: '0.5',
      stages: [{ stage_id: 'plan1:1', quantity: '1', level_eur: '400', state: 'unfinished' }],
      hasProjection: false,
      fixedFee: '5',
      feeRatePct: '0',
      spreadPct: '0',
    });
    (root.querySelector('button') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);

    expect(root.textContent).toContain('Profit unverified');
    expect(root.textContent).not.toContain('Estimated profit with verified inputs');
    expect(root.textContent).not.toContain('Estimated loss');
  } finally {
    cleanup?.();
    vi.useRealTimers();
  }
});

test('stale or unknown-observation quotes suspend reached-stage prompts while leaving #crypto-plan untouched', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(nowIso));
  let cleanup: (() => void) | undefined;
  try {
    let current = makeContext();
    const responses: Array<string | undefined> = [];
    const reader = { read: async (coin: string) => coin === 'BTC-EUR' ? current : { snapshot: current.snapshot, state: { version: '0', plan: null }, fees: null } };
    const request = vi.fn(async (_url: string, init: RequestInit) => {
      const payload = JSON.parse(String(init.body));
      const result = await previewStageReview(payload, reader, nowIso);
      if (payload.coin === 'BTC-EUR') responses.push(result.state);
      return Response.json(result);
    });
    const root = setupDom('Accepted BTC plan remains untouched');
    cleanup = cryptoStageUI(root, request, () => Date.parse(nowIso));
    await vi.advanceTimersByTimeAsync(0);
    expect(root.textContent).toContain('plan1:1');

    current = makeContext({ observedAt: '2026-10-23T11:54:59Z' });
    (root.querySelector('button') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);

    expect(responses.at(-1)).toBe('stale');
    expect(root.textContent).toContain('A reference quote with a verified observation time within five minutes is required.');
    expect(root.textContent).not.toContain('plan1:1');
    expect(document.querySelector('#crypto-plan')!.textContent).toBe('Accepted BTC plan remains untouched');

    current = makeContext({ observedAt: 'unknown' });
    (root.querySelector('button') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);

    expect(responses.at(-1)).toBe('stale');
    expect(root.textContent).toContain('A reference quote with a verified observation time within five minutes is required.');
    expect(root.textContent).not.toContain('plan1:1');
    expect(document.querySelector('#crypto-plan')!.textContent).toBe('Accepted BTC plan remains untouched');
  } finally {
    cleanup?.();
    vi.useRealTimers();
  }
});

test('quote at exact 5m00s stays ready in UI until 1ms past five minutes', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(nowIso));
  let cleanup: (() => void) | undefined;
  try {
    const current = makeContext({ observedAt: '2026-10-23T11:55:00Z' });
    const reader = { read: async (coin: string) => coin === 'BTC-EUR' ? current : { snapshot: current.snapshot, state: { version: '0', plan: null }, fees: null } };
    const request = vi.fn(async (_url: string, init: RequestInit) => Response.json(await previewStageReview(JSON.parse(String(init.body)), reader, new Date(Date.now()).toISOString())));
    const root = setupDom();
    cleanup = cryptoStageUI(root, request);
    await vi.advanceTimersByTimeAsync(0);

    expect(root.textContent).toContain('plan1:1');
    expect(root.textContent).not.toContain('Current review expired');

    await vi.advanceTimersByTimeAsync(1);
    expect(root.textContent).toContain('Current review expired. Review again for current quotes and fee evidence.');
    expect(root.textContent).not.toContain('plan1:1');

    (root.querySelector('button') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.textContent).toContain('A reference quote with a verified observation time within five minutes is required.');
    expect(root.textContent).not.toContain('plan1:1');
  } finally {
    cleanup?.();
    vi.useRealTimers();
  }
});
