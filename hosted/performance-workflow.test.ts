// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { validHistory } from './history-contract';
// @ts-expect-error deployed browser module
import { renderPerformance } from './public/performance.js';

const start = '2026-01-01T00:00:00Z', end = '2026-01-05T00:00:00Z';
const snapshot = { generation_id: 'g1', read_model: {} };
function period() {
  return { state: 'ready', start, end, shorter_coverage: false,
    points: ['1000', '1010', '1020', '1030', '1047'].map((equity_eur, index) => ({ cutoff: `2026-01-0${index + 1}T00:00:00Z`, equity_eur })),
    estimated_return: { state: 'ready', percent: '4.7', cutoff: end, method: 'geometrically_linked_daily_modified_dietz' },
    attribution: { retained_gain_change_eur: '0', realized_gain_change_eur: '46', net_income_eur: '3', portfolio_costs_eur: '2', net_external_flows_eur: '0', net_gain_eur: '47' },
    assets: [{ symbol: 'SOLD', realized_gain_change_eur: '46', retained_gain_change_eur: '0' }], diagnostics: [] };
}
const envelope = (selected = 'ALL', value: any = period()) => ({ state: 'ready', generation_id: 'g1', period_name: selected,
  cutoff: end, ledger_version: 'source-ledger', settings_version: 'history-settings', periods: {}, period: value });
function mount() { const target = document.createElement('section'); document.body.replaceChildren(target); return target; }
afterEach(() => { vi.useRealTimers(); document.querySelector('section')?.remove(); window.history.replaceState(null, '', '#snapshot'); });

test('period chart and result load only when opened and share pinned observed endpoints', async () => {
  window.history.replaceState(null, '', '#snapshot');
  const target = mount(), requests: string[] = [];
  renderPerformance(target, snapshot, async (url: string) => { requests.push(url); return Response.json(envelope()); });
  expect(requests).toEqual([]);
  Array.from(target.querySelectorAll('button')).find(button => button.textContent === 'Load finalized history')!.click();
  await vi.waitFor(() => expect(target.textContent).toContain('EUR 47'));
  expect(requests).toEqual(['/api/history?generation_id=g1&period=ALL']);
  expect(target.textContent).toContain('Estimated cash-flow-adjusted return: 4.7%');
  expect(target.textContent).toContain('Finalized percentage cutoff: ' + end);
  expect(target.querySelector('svg')?.getAttribute('aria-label')).toContain(start);
  expect(target.querySelector('svg')?.getAttribute('aria-label')).toContain(end);
  expect(target.textContent).toContain('SOLD');
});

test('valid unavailable periods explain shorter coverage without keeping the previous chart', async () => {
  window.history.replaceState(null, '', '#performance');
  const target = mount();
  await renderPerformance(target, snapshot, async (url: string) => Response.json(url.includes('period=1Y')
    ? envelope('1Y', { state: 'unavailable', start, end, shorter_coverage: true, points: [], diagnostics: ['missing_observed_price:ETF'] }) : envelope()));
  Array.from(target.querySelectorAll('button')).find(button => button.textContent === '1Y')!.click();
  await vi.waitFor(() => expect(target.textContent).toContain('Shorter observed coverage'));
  expect(target.textContent).toContain('missing_observed_price:ETF');
  expect(target.textContent).toContain('Estimated cash-flow-adjusted return unavailable');
  expect(target.textContent).not.toContain('4.7%');
  expect(target.querySelector('svg')).toBeNull();
});

test('shorter all-time coverage names the missing opening and keeps chart and euro results on the observed interval', async () => {
  window.history.replaceState(null, '', '#performance');
  const target = mount(), value = period();
  Object.assign(value, { requested_start: '2025-12-31T00:00:00Z', shorter_coverage: true });
  await renderPerformance(target, snapshot, async () => Response.json(envelope('ALL', value)));
  expect(target.textContent).toContain('Requested opening: 2025-12-31T00:00:00Z');
  expect(target.textContent).toContain(`Observed opening: ${start}`);
  expect(target.textContent).toContain('EUR 47');
  expect(target.querySelector('svg')?.getAttribute('aria-label')).toBe(`Observed equity from ${start} to ${end}`);
});

test('failed or mismatched generation reads preserve the prior period and its original labels', async () => {
  window.history.replaceState(null, '', '#performance');
  const target = mount(); let count = 0;
  await renderPerformance(target, snapshot, async () => ++count === 1 ? Response.json(envelope()) : count === 2 ? Response.json({ ...envelope('1Y'), generation_id: 'another-generation' }) : Response.json({}, { status: 503 }));
  const chart = target.querySelector('svg');
  Array.from(target.querySelectorAll('button')).find(button => button.textContent === '1Y')!.click();
  await vi.waitFor(() => expect(target.textContent).toContain('previous displayed period'));
  expect(target.querySelector('svg')).toBe(chart);
  expect(target.textContent).toContain('All time | ' + start);
  expect(target.textContent).not.toContain('1Y |');
  Array.from(target.querySelectorAll('button')).find(button => button.textContent === '1M')!.click();
  await vi.waitFor(() => expect(count).toBe(3));
  expect(target.querySelector('svg')).toBe(chart);
});

test('first-funded return opening stays distinct and audit pages fetch only on expansion', async () => {
  window.history.replaceState(null, '', '#performance');
  const target = mount(), requests: string[] = [], value = period();
  Object.assign(value.estimated_return, { opening_coverage: 'first_funded_baseline', start: '2026-01-03T00:00:00Z' });
  await renderPerformance(target, snapshot, async (url: string) => {
    requests.push(url);
    if (url.includes('offset=')) return Response.json({ state: 'ready', generation_id: 'g1', period_name: 'ALL', ledger_version: 'source-ledger', settings_version: 'history-settings',
      offset: '0', next_offset: null, points: [{ cutoff: start, equity_eur: '1000', observed_prices: { FUND: { provider: 'dated-source', observed_at: start, retrieved_at: end, currency: 'EUR', adjustment_basis: 'unadjusted' } } }],
      daily: [{ start, cutoff: end, net_gain_eur: '47', external_flows_eur: '0', weighted_external_flows_eur: '0', denominator_eur: '1000', fraction: '0.047', flows: [{ transaction_id: 'source-flow', at: start, amount_eur: '500', remaining_interval_weight: '0.5' }] }] });
    return Response.json(envelope('ALL', value));
  });
  expect(target.textContent).toContain('Percentage opening: 2026-01-03T00:00:00Z');
  expect(target.textContent).toContain('Verified zero-capital prefunding intervals');
  expect(requests).toHaveLength(1);
  const details = target.querySelector('details')!; details.open = true; details.dispatchEvent(new Event('toggle'));
  await vi.waitFor(() => expect(target.textContent).toContain('dated-source'));
  expect(requests[1]).toBe('/api/history?generation_id=g1&period=ALL&offset=0');
  expect(target.textContent).toContain('remaining interval weight 0.5');
  expect(target.textContent).toContain('source-flow');
});

test('missing history never creates a zero or demonstration chart', async () => {
  window.history.replaceState(null, '', '#performance');
  const target = mount();
  await renderPerformance(target, snapshot, async () => Response.json({ state: 'unavailable', generation_id: 'g1', reason: 'history_not_supplied' }));
  expect(target.textContent).toContain('Observed history unavailable');
  expect(target.textContent).not.toContain('EUR 0');
  expect(target.querySelector('svg')).toBeNull();
});

test('late period responses cannot replace a newer selection or a newly accepted generation', async () => {
  window.history.replaceState(null, '', '#performance');
  const target = mount(), releases: ((value: Response) => void)[] = [];
  await renderPerformance(target, snapshot, async (url: string) => url.includes('period=1Y')
    ? new Promise<Response>(resolve => { releases.push(resolve); }) : Response.json(envelope(url.includes('period=1M') ? '1M' : 'ALL')));
  Array.from(target.querySelectorAll('button')).find(button => button.textContent === '1Y')!.click();
  Array.from(target.querySelectorAll('button')).find(button => button.textContent === '1M')!.click();
  await vi.waitFor(() => expect(target.textContent).toContain('1M | ' + start));
  releases[0](Response.json(envelope('1Y')));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(target.textContent).toContain('1M | ' + start);
  Array.from(target.querySelectorAll('button')).find(button => button.textContent === '1Y')!.click();
  await renderPerformance(target, { ...snapshot, generation_id: 'g2' }, async () => Response.json({ ...envelope('1M'), generation_id: 'g2' }));
  releases[1](Response.json(envelope('1Y')));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(target.textContent).toContain('1M | ' + start);
  expect(target.textContent).not.toContain('1Y |');
  expect(target.querySelector('[data-history-view]')?.getAttribute('data-generation')).toBe('g2');
});

test('controlled intraday clock separates intraday EUR cutoff from finalized endpoint-deposit percentage cutoff', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-02T14:30:00Z'));
  const intradayCutoff = new Date().toISOString().replace('.000Z', 'Z');
  const finalizedCutoff = '2026-01-02T00:00:00Z';
  window.history.replaceState(null, '', '#performance');
  const target = mount();
  const intradaySnapshot = { generation_id: 'g-clock', read_model: { cutoff: intradayCutoff } };
  const dayStart = '2026-01-01T00:00:00Z';
  const summaryPeriod = {
    state: 'ready',
    start: dayStart,
    end: finalizedCutoff,
    requested_start: dayStart,
    shorter_coverage: false,
    points: [
      { cutoff: dayStart, equity_eur: '1000' },
      { cutoff: finalizedCutoff, equity_eur: '1600' },
    ],
    estimated_return: {
      state: 'ready',
      method: 'geometrically_linked_daily_modified_dietz',
      start: dayStart,
      cutoff: finalizedCutoff,
      percent: '10',
      diagnostics: [],
    },
    attribution: {
      retained_gain_change_eur: '100',
      realized_gain_change_eur: '0',
      net_income_eur: '0',
      portfolio_costs_eur: '0',
      net_external_flows_eur: '500',
      net_gain_eur: '100',
    },
    assets: [],
    diagnostics: [],
  };
  await renderPerformance(target, intradaySnapshot, async (url: string) => {
    if (url.includes('offset=')) {
      return Response.json({
        state: 'ready',
        generation_id: 'g-clock',
        period_name: 'ALL',
        ledger_version: 'source-ledger',
        settings_version: 'history-settings',
        offset: '0',
        next_offset: null,
        points: [
          { cutoff: dayStart, equity_eur: '1000', observed_prices: {} },
          { cutoff: finalizedCutoff, equity_eur: '1600', observed_prices: {} },
        ],
        daily: [
          {
            start: dayStart,
            cutoff: finalizedCutoff,
            net_gain_eur: '100',
            external_flows_eur: '500',
            weighted_external_flows_eur: '0',
            denominator_eur: '1000',
            fraction: '0.1',
            flows: [
              {
                transaction_id: 'dep-endpoint',
                at: '2026-01-02T00:00:00+00:00',
                amount_eur: '500',
                remaining_interval_weight: '0',
              },
            ],
          },
        ],
      });
    }
    return Response.json({
      state: 'ready',
      generation_id: 'g-clock',
      period_name: 'ALL',
      cutoff: finalizedCutoff,
      ledger_version: 'source-ledger',
      settings_version: 'history-settings',
      periods: {},
      period: summaryPeriod,
    });
  });

  expect(target.textContent).toContain('Net investment gain EUR 100');
  expect(target.textContent).toContain('External flows EUR 500');
  expect(target.textContent).toContain('Estimated cash-flow-adjusted return: 10%');
  expect(target.textContent).toContain(`Current intraday EUR cutoff: ${intradayCutoff}`);
  expect(target.textContent).toContain(`Finalized percentage cutoff: ${finalizedCutoff}`);

  const details = target.querySelector('details')!;
  details.open = true;
  details.dispatchEvent(new Event('toggle'));
  await vi.waitFor(() => expect(target.textContent).toContain('weighted flows EUR 0'));
  expect(target.textContent).toContain('denominator EUR 1000');
  expect(target.textContent).toContain('remaining interval weight 0');
});

test('full withdrawal and refunding renders separate supported funded sequences without linking them', async () => {
  window.history.replaceState(null, '', '#performance');
  const target = mount();
  const splitCutoff = '2026-01-07T00:00:00Z';
  const intradaySnapshot = { generation_id: 'g-split', read_model: { cutoff: '2026-01-07T14:30:00Z' } };
  const splitPeriod = {
    state: 'ready',
    start,
    end: splitCutoff,
    requested_start: start,
    shorter_coverage: false,
    points: [
      { cutoff: '2026-01-01T00:00:00Z', equity_eur: '1000' },
      { cutoff: '2026-01-03T00:00:00Z', equity_eur: '0' },
      { cutoff: '2026-01-05T00:00:00Z', equity_eur: '500' },
      { cutoff: splitCutoff, equity_eur: '660' },
    ],
    estimated_return: {
      state: 'unavailable',
      method: 'geometrically_linked_daily_modified_dietz',
      start,
      cutoff: splitCutoff,
      percent: null,
      diagnostics: ['nonpositive_daily_dietz_denominator', 'full_withdrawal_refunding_split'],
      supported_sequences: [
        { start: '2026-01-01T00:00:00Z', cutoff: '2026-01-03T00:00:00Z', percent: '21' },
        { start: '2026-01-05T00:00:00Z', cutoff: splitCutoff, percent: '32' },
      ],
    },
    attribution: {
      retained_gain_change_eur: '0',
      realized_gain_change_eur: '0',
      net_income_eur: '370',
      portfolio_costs_eur: '0',
      net_external_flows_eur: '-710',
      net_gain_eur: '370',
    },
    assets: [],
    diagnostics: [],
  };

  await renderPerformance(target, intradaySnapshot, async () => Response.json({
    state: 'ready',
    generation_id: 'g-split',
    period_name: 'ALL',
    cutoff: splitCutoff,
    ledger_version: 'source-ledger',
    settings_version: 'history-settings',
    periods: {},
    period: splitPeriod,
  }));

  expect(target.textContent).toContain('Estimated cash-flow-adjusted return unavailable');
  expect(target.textContent).toContain('Current intraday EUR cutoff: 2026-01-07T14:30:00Z');
  expect(target.textContent).toContain(`Finalized percentage cutoff: ${splitCutoff}`);
  expect(target.textContent).toMatch(/full withdrawal\/refunding zero-capital boundary/i);
  expect(target.textContent).toContain('2026-01-01T00:00:00Z to 2026-01-03T00:00:00Z: 21%');
  expect(target.textContent).toContain(`2026-01-05T00:00:00Z to ${splitCutoff}: 32%`);
  expect(target.textContent).not.toContain('Estimated cash-flow-adjusted return:');
  expect(target.textContent).not.toContain('59.72%');
});

test('validHistory accepts valid supported_sequences on unavailable estimates and rejects invalid contracts', () => {
  const historyStart = '2026-01-01T00:00:00Z';
  const historyEnd = '2026-01-07T00:00:00Z';
  const model = { ledger_version: 'source-ledger', cutoff: historyEnd };
  const points = Array.from({ length: 7 }, (_, index) => ({
    cutoff: `2026-01-0${index + 1}T00:00:00Z`,
    equity_eur: index < 2 ? '1000' : index < 4 ? '0' : '500',
    observed_prices: {},
  }));
  const makeDaily = (from: string, to: string, fraction: string) => ({
    start: from,
    cutoff: to,
    net_gain_eur: '100',
    external_flows_eur: '0',
    weighted_external_flows_eur: '0',
    denominator_eur: '1000',
    fraction,
    flows: [],
  });
  const basePeriod = (estimated_return: Record<string, unknown>) => ({
    state: 'ready',
    start: historyStart,
    end: historyEnd,
    requested_start: historyStart,
    shorter_coverage: false,
    diagnostics: [],
    points,
    attribution: {
      retained_gain_change_eur: '0',
      realized_gain_change_eur: '0',
      net_income_eur: '370',
      portfolio_costs_eur: '0',
      net_external_flows_eur: '-710',
      net_gain_eur: '370',
    },
    assets: [],
    estimated_return,
  });
  const makeHistory = (estimated_return: Record<string, unknown>) => ({
    schema_version: 'observed-history-v1',
    ledger_version: 'source-ledger',
    settings_version: 'history-settings',
    cutoff: historyEnd,
    periods: Object.fromEntries(
      ['ALL', 'YTD', '1Y', '3M', '1M', '1W'].map(name => [name, basePeriod(structuredClone(estimated_return))]),
    ),
  });
  const validSequences = [
    {
      start: '2026-01-01T00:00:00Z',
      cutoff: '2026-01-03T00:00:00Z',
      percent: '21',
      daily: [
        makeDaily('2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', '0.1'),
        makeDaily('2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z', '0.1'),
      ],
    },
    {
      start: '2026-01-05T00:00:00Z',
      cutoff: '2026-01-07T00:00:00Z',
      percent: '32',
      daily: [
        makeDaily('2026-01-05T00:00:00Z', '2026-01-06T00:00:00Z', '0.2'),
        makeDaily('2026-01-06T00:00:00Z', '2026-01-07T00:00:00Z', '0.1'),
      ],
    },
  ];
  const validUnavailable = {
    state: 'unavailable',
    method: 'geometrically_linked_daily_modified_dietz',
    start: historyStart,
    cutoff: historyEnd,
    percent: null,
    diagnostics: ['nonpositive_daily_dietz_denominator', 'full_withdrawal_refunding_split'],
    daily: [],
    supported_sequences: validSequences,
  };

  expect(validHistory(makeHistory(validUnavailable), model)).toBe(true);

  expect(validHistory(makeHistory({
    ...validUnavailable,
    state: 'ready',
    percent: '10',
  }), model)).toBe(false);

  expect(validHistory(makeHistory({
    ...validUnavailable,
    supported_sequences: [
      validSequences[0],
      { ...validSequences[1], start: '2026-01-02T00:00:00Z' },
    ],
  }), model)).toBe(false);

  expect(validHistory(makeHistory({
    ...validUnavailable,
    supported_sequences: [
      { ...validSequences[0], start: '2025-12-31T00:00:00Z' },
      validSequences[1],
    ],
  }), model)).toBe(false);

  expect(validHistory(makeHistory({
    ...validUnavailable,
    supported_sequences: [
      validSequences[0],
      { ...validSequences[1], cutoff: '2026-01-08T00:00:00Z' },
    ],
  }), model)).toBe(false);

  expect(validHistory(makeHistory({
    ...validUnavailable,
    supported_sequences: [
      { ...validSequences[0], daily: [] },
      validSequences[1],
    ],
  }), model)).toBe(false);
});
