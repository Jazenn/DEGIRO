import Decimal from 'decimal.js';
import { expect, test } from 'vitest';
import { prepareCryptoPlan, type PlanTerms, type PlanRequest } from './crypto-plan';
import { now, snapshot, terms, request } from './crypto-plan-test-support';
test('explicit original tactical shares round down with visible residual and protected core', () => {
  const plan = prepareCryptoPlan(snapshot, terms, request, now, {});
  expect(plan.original_tactical_quantity).toBe('0.81');
  expect(plan.stages.map(stage => stage.quantity)).toEqual(['0.4','0.2','0.1']);
  expect(plan.rounding_residual_quantity).toBe('0.11');
  expect(plan.core_quantity).toBe('0.2');
  expect(plan.financial_settings_version).toBe('financial1');
});

test('missing core, invalid coverage and infeasible rounded stages require explicit correction', () => {
  for (const edit of [{core_quantity: '0'}, {core_quantity: ''}, {proportions:['50','30','19']}, {levels_eur:['100','100','300']}, {core_quantity:'1.00'}]) {
    expect(() => prepareCryptoPlan(snapshot, terms, { ...request, ...edit }, now, {})).toThrow();
  }
  expect(() => prepareCryptoPlan(snapshot, {...terms, evidence:''}, request, now, {})).toThrow('reviewed_sale_quantity_terms_required');
  expect(() => prepareCryptoPlan(snapshot, {...terms, minimum_notional_eur:'40'}, request, now, {})).toThrow('stage_below_reviewed_minimum');
  expect(() => prepareCryptoPlan(snapshot, terms, request, '2027-01-01T00:00:00Z', {})).toThrow('reviewed_sale_quantity_terms_required');
});

test('canonical small scientific-notation holdings retain verified execution precision', () => {
  const small = structuredClone(snapshot); small.read_model.ledger.positions[0].quantity='1E-8';
  const plan=prepareCryptoPlan(small,{...terms,quantity_step:'0.000000001',minimum_quantity:'0.000000001'},
    {...request,core_quantity:'0.000000002',proportions:['50','25','25']},now,{});
  expect(plan.stages.map(stage=>stage.quantity)).toEqual(['0.000000004','0.000000002','0.000000002']);
  expect(plan.rounding_residual_quantity).toBe('0');
});

test('decimal proportions totaling 100 preserve original tactical quantity and never consume retained core', () => {
  const coarse = prepareCryptoPlan(snapshot, terms, { ...request, proportions: ['33.33', '33.33', '33.34'] }, now, {});
  expect(coarse.stages.map(stage => stage.quantity)).toEqual(['0.2', '0.2', '0.2']);
  expect(coarse.rounding_residual_quantity).toBe('0.21');
  expect(coarse.core_quantity).toBe('0.2');
  const coarseTotal = coarse.stages.reduce((sum, stage) => sum.plus(stage.quantity), new Decimal(0));
  expect(coarseTotal.plus(coarse.rounding_residual_quantity).toFixed()).toBe(coarse.original_tactical_quantity);
  expect(coarseTotal.lte(coarse.original_tactical_quantity)).toBe(true);
  expect(new Decimal(coarse.core_quantity).plus(coarse.original_tactical_quantity).toFixed()).toBe(coarse.held_quantity_at_acceptance);

  const fine = prepareCryptoPlan(snapshot, { ...terms, quantity_step: '0.0001', minimum_quantity: '0.0001' },
    { ...request, proportions: ['33.33', '33.33', '33.34'] }, now, {});
  expect(fine.stages.map(stage => stage.quantity)).toEqual(['0.2699', '0.2699', '0.27']);
  expect(fine.rounding_residual_quantity).toBe('0.0002');
  const fineTotal = fine.stages.reduce((sum, stage) => sum.plus(stage.quantity), new Decimal(0));
  expect(fineTotal.plus(fine.rounding_residual_quantity).toFixed()).toBe('0.81');
  expect(fineTotal.lte(fine.original_tactical_quantity)).toBe(true);
  expect(fine.core_quantity).toBe('0.2');
});

test('negative, zero, and mismatched proportions plus core-consuming quantities are rejected', () => {
  for (const proportions of [
    ['0', '50', '50'],
    ['50', '0', '50'],
    ['100', '0', '0'],
    ['-10', '60', '50'],
    ['50', '-10', '60'],
    ['33.33', '33.33', '33.33'],
    ['33.34', '33.34', '33.34'],
  ]) {
    expect(() => prepareCryptoPlan(snapshot, terms, { ...request, proportions }, now, {})).toThrow('invalid_crypto_plan');
  }
  for (const core_quantity of ['1.01', '1.5']) {
    expect(() => prepareCryptoPlan(snapshot, terms, { ...request, core_quantity }, now, {})).toThrow('positive_tactical_quantity_required');
  }
});
