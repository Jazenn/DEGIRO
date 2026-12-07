// Validate the persisted history envelope without recalculating financial results.
type RecordValue = Record<string, unknown>;
const object = (value: unknown): value is RecordValue => !!value && typeof value === 'object' && !Array.isArray(value);
const decimal = (value: unknown) => typeof value === 'string' && /^-?\d+(?:\.\d+)?(?:E[+-]?\d+)?$/i.test(value);
const midnight = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T00:00:00Z$/.test(value) && Number.isFinite(Date.parse(value));
const strings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string');
const validSequences = (value: unknown, period: RecordValue) => Array.isArray(value)
  && value.every((seq, index, sequences) => object(seq) && midnight(seq.start) && midnight(seq.cutoff)
    && Date.parse(seq.start) >= Date.parse(String(period.start))
    && Date.parse(seq.cutoff) <= Date.parse(String(period.end))
    && Date.parse(seq.start) < Date.parse(seq.cutoff)
    && decimal(seq.percent)
    && Array.isArray(seq.daily) && seq.daily.length > 0 && seq.daily.every(object)
    && (index === 0 || Date.parse(String((sequences[index - 1] as RecordValue).cutoff)) <= Date.parse(seq.start)));
export function validHistory(history: unknown, model: RecordValue): boolean {
  if (history === undefined) return true;
  if (!object(history) || history.schema_version !== 'observed-history-v1'
      || history.ledger_version !== model.ledger_version || typeof history.settings_version !== 'string' || !history.settings_version
      || !midnight(history.cutoff) || Date.parse(history.cutoff) > Date.parse(String(model.cutoff)) || !object(history.periods)) return false;
  if (!Object.keys(history.periods).length) return strings(history.diagnostics);
  if (Object.keys(history.periods).sort().join(',') !== ['ALL', 'YTD', '1Y', '3M', '1M', '1W'].sort().join(',')) return false;
  return Object.values(history.periods).every(period => {
    if (!object(period) || !['ready', 'unavailable'].includes(String(period.state))
        || !midnight(period.start) || period.end !== history.cutoff || !midnight(period.requested_start)
        || typeof period.shorter_coverage !== 'boolean' || !strings(period.diagnostics) || !Array.isArray(period.points)) return false;
    if (period.estimated_return !== undefined) {
      const estimate = period.estimated_return;
      if (!object(estimate) || !['ready', 'unavailable'].includes(String(estimate.state))
          || estimate.method !== 'geometrically_linked_daily_modified_dietz' || estimate.cutoff !== period.end
          || !strings(estimate.diagnostics) || !Array.isArray(estimate.daily)) return false;
      if (estimate.start !== period.start && !(estimate.opening_coverage === 'first_funded_baseline'
          && estimate.requested_start === period.start && midnight(estimate.start)
          && estimate.start > String(period.start) && estimate.start < String(period.end)
          && Array.isArray(estimate.excluded_prefunding_intervals)
          && estimate.excluded_prefunding_intervals.every(midnight)
          && estimate.excluded_prefunding_intervals.at(-1) === estimate.start)) return false;
      if (estimate.state === 'ready' ? !decimal(estimate.percent) : estimate.percent !== null) return false;
      if (period.state !== 'ready' && estimate.state === 'ready') return false;
      if (estimate.supported_sequences !== undefined && (estimate.state !== 'unavailable' || estimate.percent !== null || !validSequences(estimate.supported_sequences, period))) return false;
    }
    if (period.state === 'unavailable') return period.attribution === undefined;
    if (!object(period.attribution) || !['retained_gain_change_eur', 'realized_gain_change_eur', 'net_income_eur', 'portfolio_costs_eur', 'net_external_flows_eur', 'net_gain_eur'].every(key => decimal(period.attribution && (period.attribution as RecordValue)[key]))
        || !Array.isArray(period.assets) || !period.assets.every(asset => object(asset) && typeof asset.broker_asset_id === 'string' && decimal(asset.retained_gain_change_eur) && decimal(asset.realized_gain_change_eur))) return false;
    return period.points.length >= 2 && period.points.every((point, index, points) => object(point)
      && midnight(point.cutoff) && decimal(point.equity_eur) && object(point.observed_prices)
      && (index === 0 ? point.cutoff === period.start : Date.parse(point.cutoff) - Date.parse((points[index - 1] as RecordValue).cutoff as string) === 86400000)
      && (index !== points.length - 1 || point.cutoff === period.end));
  });
}
