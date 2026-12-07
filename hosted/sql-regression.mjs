// Actual PostgreSQL execution: isolated WebAssembly database, no external service or credentials.
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const source = name => readFile(new URL(`./${name}.sql`, import.meta.url), 'utf8');

test('quote source migration preserves existing mappings and requires explicit Kraken configuration', async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE TABLE hosted_quote_mappings(symbol text PRIMARY KEY,provider text NOT NULL CHECK(provider IN ('binance','yahoo')),provider_symbol text NOT NULL,evidence text NOT NULL); INSERT INTO hosted_quote_mappings VALUES('BTC-EUR','binance','BTCEUR','invented existing mapping')");
    await db.exec(await source('kraken-quotes-schema'));
    const rows = (await db.query('SELECT * FROM hosted_quote_mappings')).rows;
    assert.deepEqual(rows, [{ symbol: 'BTC-EUR', provider: 'binance', provider_symbol: 'BTCEUR', evidence: 'invented existing mapping' }]);
    await db.exec("INSERT INTO hosted_quote_mappings VALUES('ETH-EUR','kraken','XETHZEUR','invented explicit mapping')");
    assert.equal((await db.query("SELECT provider FROM hosted_quote_mappings WHERE symbol='ETH-EUR'")).rows[0].provider, 'kraken');
    await assert.rejects(db.exec("INSERT INTO hosted_quote_mappings VALUES('OTHER','unapproved','OTHER','unapproved')"), /check constraint/);
  } finally { await db.close(); }
});

test('PostgreSQL target retries and valuation publication preserve immutable ledger facts', async () => {
  const db = new PGlite();
  try {
    for (const name of ['schema', 'targets-schema', 'import-schema', 'valuation-schema']) await db.exec(await source(name));
    const query = async (sql, params = []) => (await db.query(sql, params)).rows;
    const targets = [{ asset_id: 'SYNTHETIC-A', target_pct: '100' }];
    const save = async (id, version, value = targets) => (await query('SELECT hosted_save_targets($1,$2,$3::jsonb) AS result', [id,version,JSON.stringify(value)]))[0].result;
    const saved = await save('first-operation', 0);
    assert.equal(saved.state, 'saved');
    assert.deepEqual(await save('first-operation', 0), saved);
    assert.equal((await save('stale-operation', 0)).state, 'conflict');
    assert.equal((await save('first-operation', 1)).state, 'conflict');
    await assert.rejects(save('invalid-operation', 1, [{ asset_id: 'SYNTHETIC-A', target_pct: '99' }]), /Invalid targets/);
    const model = JSON.parse(await readFile(new URL('./synthetic.fixture', import.meta.url), 'utf8'));
    model.rebalancing_targets_version = '1';
    await query("INSERT INTO hosted_snapshot_generations(generation_id,data_classification,read_model) VALUES('original','synthetic',$1::jsonb)",[JSON.stringify(model)]);
    await db.exec("INSERT INTO hosted_snapshot_pointer VALUES(true,'original')");
    await assert.rejects(db.exec("UPDATE hosted_snapshot_generations SET published_at=now() WHERE generation_id='original'"), /immutable/);
    const publish = async (id, expected, version, value, deadline = '2099-01-01T00:00:00Z') =>
      (await query('SELECT hosted_publish_valuation($1,$2,$3,$4::jsonb,$5::timestamptz) AS result',[id,expected,version,JSON.stringify(value),deadline]))[0].result;
    assert.equal(await publish('stale-generation','missing',1,model),false);
    assert.equal(await publish('stale-targets','original',0,model),false);
    assert.equal(await publish('expired','original',1,model,'2000-01-01T00:00:00Z'),false);
    const next = structuredClone(model);
    next.cutoff = '2026-10-23T10:00:01Z';
    Object.assign(next.ledger,{ market_value_eur:'1200',equity_eur:'1200',net_gain_eur:'195',attributed_gain_eur:'195' });
    Object.assign(next.ledger.positions[0],{ market_value_eur:'1200',held_gain_eur:'195' });
    next.observed_prices.SYNTHETIC.price_eur = '1200';
    // Valid refresh reaches every JSONB invariant; a mocked SQL transport missed precedence errors here.
    assert.equal(await publish('refreshed','original',1,next),true);
    const immutableEdits = [
      value => { value.settings_version = 'changed-financial-settings'; },
      value => { value.ledger.cash_balance_eur = '1'; },
      value => { value.ledger.net_external_contributions_eur = '1'; },
      value => { value.ledger.positions[0].quantity = '2'; },
      value => { value.ledger.positions[0].lots[0].cost_eur = '0'; },
      value => { value.ledger.positions[0].realized_gain_eur = '100'; },
      value => { value.ledger_cutoff = value.cutoff; },
      value => { value.portfolio_history = { settings_version:'invented' }; },
    ];
    for (const [index, edit] of immutableEdits.entries()) {
      const invalid = structuredClone(next); edit(invalid);
      await assert.rejects(publish('invalid-'+index,'refreshed',1,invalid), /Inconsistent valuation/);
    }
    assert.equal((await query('SELECT generation_id FROM hosted_snapshot_pointer'))[0].generation_id,'refreshed');
    assert.equal((await query("SELECT count(*)::text AS count FROM hosted_snapshot_generations"))[0].count,'2');
    const permissions = await query("SELECT has_function_privilege('public',oid,'EXECUTE') AS allowed FROM pg_proc WHERE proname IN ('hosted_save_targets','hosted_publish_valuation')");
    assert.equal(permissions.length,2); assert.ok(permissions.every(row => !row.allowed));
    await db.exec(`CREATE ROLE synthetic_worker;
      GRANT SELECT ON hosted_targets,hosted_snapshot_pointer,hosted_snapshot_generations TO synthetic_worker;
      GRANT SELECT(job_id,state,history_state,attempts,diagnostics,generation_id,created_at,updated_at) ON hosted_import_jobs TO synthetic_worker;
      GRANT EXECUTE ON FUNCTION hosted_save_targets(text,bigint,jsonb),hosted_publish_valuation(text,text,bigint,jsonb,timestamptz) TO synthetic_worker;
      SET ROLE synthetic_worker`);
    assert.equal((await save('worker-role-save',1)).current.version,'2');
    const permitted = structuredClone(next); permitted.rebalancing_targets_version = '2';
    assert.equal(await publish('worker-refreshed','refreshed',2,permitted),true);
    await assert.rejects(db.exec("UPDATE hosted_snapshot_pointer SET generation_id='original'"), /permission denied/);
    await assert.rejects(db.exec("UPDATE hosted_targets SET version=999"), /permission denied/);
    await assert.rejects(db.exec('SELECT csv_content FROM hosted_import_jobs'), /permission denied/);
    await assert.rejects(db.exec('SELECT * FROM hosted_target_operations'), /permission denied/);
    await db.exec('RESET ROLE; CREATE ROLE synthetic_outsider; SET ROLE synthetic_outsider');
    await assert.rejects(save('outside-role',2), /permission denied/);
    await assert.rejects(db.exec('SELECT read_model FROM hosted_snapshot_generations'), /permission denied/);
    await db.exec('RESET ROLE');
  } finally { await db.close(); }
});

test('PostgreSQL crypto plan acceptance retains history, retries safely and isolates coins', async () => {
  const db = new PGlite();
  try {
    for (const name of ['schema','targets-schema','contribution-schema','crypto-market-schema','crypto-plan-schema']) await db.exec(await source(name));
    const query = async (sql, params = []) => (await db.query(sql, params)).rows;
    const now = new Date().toISOString(), end = '2099-01-01T00:00:00Z';
    const model = { calculation_version:'decimal-accounting-v1',ledger_version:'synthetic-ledger',settings_version:'synthetic-financial',
      ledger:{schema_version:'ledger-v1',positions:[{broker_asset_id:'synthetic-btc',symbol:'BTC-EUR',asset_kind:'Cryptocurrency',cost_coverage:'verified_complete',quantity:'1'}]} };
    await query("INSERT INTO hosted_snapshot_generations VALUES('synthetic',now(),'synthetic',$1::jsonb)",[JSON.stringify(model)]);
    await db.exec(`INSERT INTO hosted_snapshot_pointer VALUES(true,'synthetic');
      INSERT INTO hosted_execution_terms VALUES('synthetic-btc','quantity1',0.01,0.01,0,0,0,0,'known','all_purchase_charges','EUR','SYNTHETIC ONLY','2000-01-01','2099-01-01');
      INSERT INTO hosted_crypto_sale_permissions VALUES('BTC-EUR','synthetic-btc','BTC-EUR','sale1','quantity1',true,'SYNTHETIC ONLY','2000-01-01','2099-01-01');
      INSERT INTO hosted_crypto_market_history VALUES('BTC-EUR','market1','{}',now(),'[]')`);
    const request = { coin:'BTC-EUR',operation_id:'synthetic-op-1',generation_id:'synthetic',expected_version:'0',core_quantity:'0.2',
      proportions:['50','30','20'],levels_eur:['100','200','300'],terms_revision:'sale1',market_version:'market1' };
    const planFor = (req, quantities = ['0.4', '0.24', '0.16'], overrides = {}) => ({
      plan_id: `plan-${req.operation_id}`, plan_version: '1', coin: 'BTC-EUR', asset_id: 'synthetic-btc',
      ledger_version: 'synthetic-ledger', financial_settings_version: 'synthetic-financial',
      held_quantity_at_acceptance: '1', core_quantity: req.core_quantity,
      original_tactical_quantity: '0.8', rounding_residual_quantity: '0',
      accepted_at: now, source_market: { valid_until: end },
      stages: quantities.map((quantity, i) => ({
        stage_id: `plan-${req.operation_id}:${i + 1}`, state: 'unfinished', quantity,
        proportion_pct: req.proportions[i], level_eur: req.levels_eur[i],
      })),
      ...overrides,
    });
    const plan = planFor(request);
    const accept = async (value, proposed = plan) => (await query('SELECT hosted_accept_crypto_plan($1::jsonb,$2::jsonb) AS result',[JSON.stringify(value),JSON.stringify(proposed)]))[0].result;
    // Database invariant enforcement rejects invalid levels, proportions, and core-consuming quantities before any plan is saved.
    const equalLevels = { ...request, operation_id: 'invalid-equal-levels', levels_eur: ['200', '200', '300'] };
    await assert.rejects(accept(equalLevels, planFor(equalLevels)), /Invalid protected stage quantities/);
    const descendingLevels = { ...request, operation_id: 'invalid-desc-levels', levels_eur: ['200', '100', '300'] };
    await assert.rejects(accept(descendingLevels, planFor(descendingLevels)), /Invalid protected stage quantities/);
    const badProportions = { ...request, operation_id: 'invalid-proportions-sum', proportions: ['50', '30', '19'] };
    await assert.rejects(accept(badProportions, planFor(badProportions, ['0.4', '0.24', '0.15'], { rounding_residual_quantity: '0.01' })), /Invalid protected stage quantities/);
    const zeroProportion = { ...request, operation_id: 'invalid-zero-proportion', proportions: ['0', '50', '50'] };
    await assert.rejects(accept(zeroProportion, planFor(zeroProportion, ['0', '0.4', '0.4'])), /Invalid protected stage quantities/);
    const stagesExceedTactical = { ...request, operation_id: 'invalid-stages-exceed-tactical' };
    await assert.rejects(accept(stagesExceedTactical, planFor(stagesExceedTactical, ['0.4', '0.24', '0.2'], { rounding_residual_quantity: '-0.04' })), /Invalid protected stage quantities/);
    const tacticalBorrowsCore = { ...request, operation_id: 'invalid-tactical-borrows-core' };
    await assert.rejects(accept(tacticalBorrowsCore, planFor(tacticalBorrowsCore, ['0.45', '0.27', '0.18'], { original_tactical_quantity: '0.9' })), /Invalid protected stage quantities/);
    const zeroTacticalCore = { ...request, operation_id: 'invalid-core-all-holding', core_quantity: '1' };
    await assert.rejects(accept(zeroTacticalCore, planFor(zeroTacticalCore, ['0', '0', '0'], { original_tactical_quantity: '0' })), /Invalid protected stage quantities/);
    const first = await accept(request); assert.equal(first.state,'accepted'); assert.equal(first.plan.core_quantity,'0.2');
    assert.deepEqual(await accept(request),first);
    assert.equal((await accept({...request,core_quantity:'0.3'})).reason,'operation_id_reused');
    assert.equal((await accept({...request,operation_id:'synthetic-op-2'})).state,'conflict');
    assert.equal((await accept({...request,operation_id:'synthetic-op-3',expected_version:'1'})).state,'replacement_required');
    assert.equal((await query("SELECT version::text FROM hosted_crypto_plan_state WHERE coin='ETH-EUR'"))[0].version,'0');
    assert.equal((await query('SELECT count(*)::text AS count FROM hosted_crypto_plan_history'))[0].count,'1');
    await db.exec(`CREATE ROLE synthetic_plan_worker;
      GRANT SELECT ON hosted_crypto_plan_state,hosted_crypto_sale_permissions TO synthetic_plan_worker;
      GRANT EXECUTE ON FUNCTION hosted_accept_crypto_plan(jsonb,jsonb) TO synthetic_plan_worker;
      SET ROLE synthetic_plan_worker`);
    assert.deepEqual(await accept(request),first);
    await assert.rejects(db.exec("UPDATE hosted_crypto_plan_state SET version=999 WHERE coin='BTC-EUR'"),/permission denied/);
    await assert.rejects(db.exec('DELETE FROM hosted_crypto_plan_history'),/permission denied/);
    await db.exec('RESET ROLE');
    assert.equal((await query("SELECT has_function_privilege('public','hosted_accept_crypto_plan(jsonb,jsonb)','EXECUTE') AS allowed"))[0].allowed,false);
  } finally { await db.close(); }
});

test('market publisher retains matching raw data, version and prepared summary on failure', async () => {
  const db = new PGlite();
  try {
    await db.exec(await source('crypto-market-schema'));
    await db.exec(await source('crypto-market-schema')); // additive migration is repeatable
    // Execute the publisher's actual psycopg statement, converting only bind syntax.
    const publisher = await readFile(new URL('../backend/crypto_market.py', import.meta.url), 'utf8');
    const statement = publisher.match(/cursor.execute\('''([\s\S]*?)'''/);
    assert.ok(statement, 'publisher persistence statement must be exercised');
    let index = 0;
    const sql = statement[1].replace(/%s/g, () => '$' + (++index));
    const publish = (version, observations, summary) => db.query(sql, ['BTC-EUR', version,
      observations === null ? null : JSON.stringify(observations), '2026-10-29T12:00:00Z', '[]',
      summary === null ? null : JSON.stringify(summary), observations === null ? null : JSON.stringify(observations),
      observations === null ? null : JSON.stringify(observations), observations === null]);
    await publish('v1', { synthetic: 'observations' }, { version: 'v1' });
    await publish('failed-v2', null, null);
    const retained = (await db.query('SELECT version,observations,prepared_summary FROM hosted_crypto_market_history')).rows[0];
    assert.deepEqual(retained, { version: 'v1', observations: { synthetic: 'observations' }, prepared_summary: { version: 'v1' } });
    await publish('partial-v3', {}, null);
    assert.deepEqual((await db.query('SELECT version,prepared_summary FROM hosted_crypto_market_history')).rows[0], { version: 'partial-v3', prepared_summary: null });
  } finally { await db.close(); }
});

test('PostgreSQL stage review MVCC statement joins plan, snapshot, sale rules, costs and execution progress with SELECT-only worker privileges', async () => {
  const db = new PGlite();
  try {
    for (const name of ['schema', 'targets-schema', 'contribution-schema', 'crypto-market-schema', 'crypto-plan-schema', 'crypto-execution-schema', 'crypto-stage-schema']) {
      await db.exec(await source(name));
    }
    await db.exec(await source('crypto-stage-schema'));
    const query = async (sql, params = []) => (await db.query(sql, params)).rows;
    const now = new Date().toISOString(), end = '2099-01-01T00:00:00Z';
    const model = {
      calculation_version: 'decimal-accounting-v1',
      ledger_version: 'synthetic-ledger',
      settings_version: 'synthetic-financial',
      ledger: {
        schema_version: 'ledger-v1',
        positions: [{
          broker_asset_id: 'synthetic-btc',
          symbol: 'BTC-EUR',
          asset_kind: 'Cryptocurrency',
          cost_coverage: 'verified_complete',
          quantity: '1',
        }],
        disposals: [],
      },
    };
    await query("INSERT INTO hosted_snapshot_generations VALUES('synthetic-stage-gen',now(),'synthetic',$1::jsonb)", [JSON.stringify(model)]);
    await db.exec(`INSERT INTO hosted_snapshot_pointer VALUES(true,'synthetic-stage-gen');
      INSERT INTO hosted_execution_terms VALUES('synthetic-btc','quantity1',0.01,0.01,0,0,0,0,'known','all_purchase_charges','EUR','SYNTHETIC ONLY','2000-01-01','2099-01-01');
      INSERT INTO hosted_crypto_sale_permissions VALUES('BTC-EUR','synthetic-btc','BTC-EUR','sale1','quantity1',true,'SYNTHETIC ONLY','2000-01-01','2099-01-01');
      INSERT INTO hosted_crypto_market_history VALUES('BTC-EUR','market1','{}',now(),'[]')`);

    const request = {
      coin: 'BTC-EUR', operation_id: 'synthetic-stage-op-1', generation_id: 'synthetic-stage-gen',
      expected_version: '0', core_quantity: '0.2', proportions: ['50', '30', '20'],
      levels_eur: ['100000', '115000', '125000'], terms_revision: 'sale1', market_version: 'market1',
    };
    const proposed = {
      plan_id: 'plan-synthetic-stage-op-1', plan_version: '1', coin: 'BTC-EUR', asset_id: 'synthetic-btc',
      ledger_version: 'synthetic-ledger', financial_settings_version: 'synthetic-financial',
      held_quantity_at_acceptance: '1', core_quantity: '0.2', original_tactical_quantity: '0.8',
      rounding_residual_quantity: '0', accepted_at: now, source_market: { valid_until: end },
      stages: [
        { stage_id: 'plan-synthetic-stage-op-1:1', state: 'unfinished', quantity: '0.4', proportion_pct: '50', level_eur: '100000' },
        { stage_id: 'plan-synthetic-stage-op-1:2', state: 'unfinished', quantity: '0.24', proportion_pct: '30', level_eur: '115000' },
        { stage_id: 'plan-synthetic-stage-op-1:3', state: 'unfinished', quantity: '0.16', proportion_pct: '20', level_eur: '125000' },
      ],
    };
    const accepted = (await query('SELECT hosted_accept_crypto_plan($1::jsonb,$2::jsonb) AS result', [JSON.stringify(request), JSON.stringify(proposed)]))[0].result;
    assert.equal(accepted.state, 'accepted');

    const reportReq = {
      action: 'report', coin: 'BTC-EUR', operation_id: 'stage-report-op-1', expected_version: '0',
      generation_id: 'synthetic-stage-gen', plan_id: 'plan-synthetic-stage-op-1',
      stage_id: 'plan-synthetic-stage-op-1:1', quantity: '0.1',
    };
    const reported = (await query('SELECT hosted_record_crypto_execution($1::jsonb) AS result', [JSON.stringify(reportReq)]))[0].result;
    assert.equal(reported.state, 'reported');

    await assert.rejects(db.exec("INSERT INTO hosted_crypto_sale_costs VALUES('BTC-EUR','bad1','sale1',5,0.1,1,0.05,'known',false,'e','s','2026-01-01','2099-01-01')"), /check constraint/);
    await assert.rejects(db.exec("INSERT INTO hosted_crypto_sale_costs VALUES('BTC-EUR','bad2','sale1',5,0.1,1,0.05,'known',true,'e','s','2099-01-01','2026-01-01')"), /check constraint/);
    await assert.rejects(db.exec("INSERT INTO hosted_crypto_sale_costs VALUES('ETH-EUR','bad3','sale1',5,0.1,1,0.05,'known',true,'e','s','2026-01-01','2099-01-01')"), /foreign key constraint/);
    await db.exec("INSERT INTO hosted_crypto_sale_costs VALUES('BTC-EUR','fee1','sale1',5,0.1,1,0.05,'known',true,'synthetic fee evidence','synthetic spread evidence','2026-01-01T00:00:00Z','2099-01-01T00:00:00Z')");

    const storeSource = await readFile(new URL('./crypto-stage-store.ts', import.meta.url), 'utf8');
    const statement = storeSource.match(/sql\.query\(`([\s\S]*?)`, \[coin\]\)/);
    assert.ok(statement, 'stage review MVCC statement must be exercised');
    const stageQuery = statement[1];

    const btcRow = (await query(stageQuery, ['BTC-EUR']))[0];
    assert.equal(btcRow.plan_version, '1');
    assert.equal(btcRow.generation_id, 'synthetic-stage-gen');
    assert.equal(btcRow.plan.plan_id, 'plan-synthetic-stage-op-1');
    assert.equal(btcRow.fees.asset_id, 'synthetic-btc');
    assert.equal(btcRow.fees.revision, 'fee1');
    assert.equal(btcRow.fees.permission_revision, 'sale1');
    assert.equal(btcRow.fees.quantity_terms_revision, 'quantity1');
    assert.equal(btcRow.fees.fixed_fee_eur, '5');
    assert.equal(btcRow.fees.fee_rate_pct, '0.1');
    assert.equal(btcRow.fees.minimum_fee_eur, '1');
    assert.equal(btcRow.fees.spread_allowance_pct, '0.05');
    assert.equal(btcRow.fees.fee_status, 'known');
    assert.equal(btcRow.fees.all_costs_reviewed, true);
    assert.equal(btcRow.fees.evidence, 'synthetic fee evidence');
    assert.equal(btcRow.fees.spread_evidence, 'synthetic spread evidence');
    for (const key of ['valid_from', 'valid_until', 'permission_valid_from', 'permission_valid_until', 'quantity_valid_from', 'quantity_valid_until']) {
      assert.match(btcRow.fees[key], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z$/);
    }
    assert.equal(btcRow.progress.pending_quantity, '0.1');
    assert.equal(btcRow.progress.stages['plan-synthetic-stage-op-1:1'].pending_quantity, '0.1');

    const ethRow = (await query(stageQuery, ['ETH-EUR']))[0];
    assert.equal(ethRow.plan_version, '0');
    assert.equal(ethRow.plan, null);
    assert.equal(ethRow.fees.revision, null);
    assert.equal(ethRow.progress.pending_quantity, '0');

    await db.exec("UPDATE hosted_crypto_sale_permissions SET revision='sale2' WHERE coin='BTC-EUR'");
    assert.equal((await query(stageQuery, ['BTC-EUR']))[0].fees.revision, null);
    await db.exec("UPDATE hosted_crypto_sale_permissions SET revision='sale1' WHERE coin='BTC-EUR'");

    await db.exec(`CREATE ROLE synthetic_stage_worker;
      GRANT SELECT ON hosted_crypto_plan_state, hosted_crypto_plan_history, hosted_snapshot_pointer, hosted_snapshot_generations, hosted_crypto_sale_permissions, hosted_execution_terms, hosted_crypto_sale_costs TO synthetic_stage_worker;
      GRANT EXECUTE ON FUNCTION hosted_read_crypto_executions(text) TO synthetic_stage_worker;
      SET ROLE synthetic_stage_worker`);
    const workerRow = (await query(stageQuery, ['BTC-EUR']))[0];
    assert.equal(workerRow.fees.revision, 'fee1');
    assert.equal(workerRow.progress.pending_quantity, '0.1');
    await assert.rejects(db.exec("INSERT INTO hosted_crypto_sale_costs VALUES('ETH-EUR','fee2','sale1',0,0,0,0,'known',true,'e','s','2026-01-01','2099-01-01')"), /permission denied/);
    await assert.rejects(db.exec('UPDATE hosted_crypto_sale_costs SET fixed_fee_eur=0'), /permission denied/);
    await assert.rejects(db.exec('DELETE FROM hosted_crypto_sale_costs'), /permission denied/);

    await db.exec('RESET ROLE; CREATE ROLE synthetic_stage_outsider; SET ROLE synthetic_stage_outsider');
    await assert.rejects(db.exec('SELECT * FROM hosted_crypto_sale_costs'), /permission denied/);
    await assert.rejects(db.exec("SELECT hosted_read_crypto_executions('BTC-EUR')"), /permission denied/);
    await db.exec('RESET ROLE');
  } finally { await db.close(); }
});
