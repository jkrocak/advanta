/**
 * Crypto view (Jeremy, Dec 6 2026): WATCH + MANUAL HOLDINGS ONLY. No crypto strategy, paper account, order or signal
 * exists or can exist here, and nothing in this folder reads or writes the stock paper portfolio (equity, cash,
 * positions, orders, ledger, stats). crypto.isolation.spec.ts enforces that on the source.
 */
export const ASSETS: Record<string, { name: string; yahoo: string; gecko: string }> = {
  BTC: { name: 'Bitcoin', yahoo: 'BTC-USD', gecko: 'bitcoin' },
  ETH: { name: 'Ether', yahoo: 'ETH-USD', gecko: 'ethereum' },
  SOL: { name: 'Solana', yahoo: 'SOL-USD', gecko: 'solana' },
  XRP: { name: 'XRP', yahoo: 'XRP-USD', gecko: 'ripple' },
  DOGE: { name: 'Dogecoin', yahoo: 'DOGE-USD', gecko: 'dogecoin' },
  LTC: { name: 'Litecoin', yahoo: 'LTC-USD', gecko: 'litecoin' },
  ADA: { name: 'Cardano', yahoo: 'ADA-USD', gecko: 'cardano' },
  AVAX: { name: 'Avalanche', yahoo: 'AVAX-USD', gecko: 'avalanche-2' },
  LINK: { name: 'Chainlink', yahoo: 'LINK-USD', gecko: 'chainlink' },
  DOT: { name: 'Polkadot', yahoo: 'DOT-USD', gecko: 'polkadot' },
};

export interface HoldingInput { asset: string; qty: number; buyPrice: number; buyDate: string; exchange?: string; notes?: string }
export interface Quote { price: number; at: string; src: string; stale?: boolean }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d: string) => DATE_RE.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

/** Validate and clean a holding body. Returns the clean fields or a list of problems. Partial = PATCH (only given fields). */
export function cleanHolding(b: any, partial = false): { ok: true; v: Partial<HoldingInput> } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const v: Partial<HoldingInput> = {};
  const has = (k: string) => b && b[k] !== undefined && b[k] !== null && b[k] !== '';
  if (has('asset') || !partial) {
    const a = String(b?.asset ?? '').trim().toUpperCase();
    if (!ASSETS[a]) errors.push(`asset must be one of ${Object.keys(ASSETS).join(', ')}`); else v.asset = a;
  }
  if (has('qty') || !partial) {
    const q = Number(b?.qty);
    if (!isFinite(q) || q <= 0 || q > 1e9) errors.push('qty must be a positive number'); else v.qty = q;
  }
  if (has('buyPrice') || !partial) {
    const p = Number(b?.buyPrice);
    if (!isFinite(p) || p < 0 || p > 1e9) errors.push('buyPrice must be zero or more (USD per unit)'); else v.buyPrice = p;
  }
  if (has('buyDate') || !partial) {
    const d = String(b?.buyDate ?? '');
    if (!validDate(d)) errors.push('buyDate must be YYYY-MM-DD'); else v.buyDate = d;
  }
  if (b?.exchange !== undefined) v.exchange = String(b.exchange ?? '').trim().slice(0, 60);
  if (b?.notes !== undefined) v.notes = String(b.notes ?? '').trim().slice(0, 500);
  return errors.length ? { ok: false, errors } : { ok: true, v };
}

export interface Row {
  id: string; asset: string; name: string; qty: number; buyPrice: number; buyDate: string; exchange: string; notes: string; source: string;
  cost: number; price: number | null; value: number | null; pnl: number | null; pnlPct: number | null; priceAt: string | null; priceSrc: string | null; priceStale: boolean; priceWhy?: string;
}

/** P/L for one holding: cost = qty x buyPrice, value = qty x price, pnl = value - cost, pct = pnl / cost. No price -> nulls (never a guess). */
export function holdingRow(h: any, q: Quote | null | undefined): Row {
  const cost = h.qty * h.buyPrice;
  const price = q && isFinite(q.price) && q.price > 0 ? q.price : null;
  const value = price == null ? null : h.qty * price;
  const pnl = value == null ? null : value - cost;
  return {
    id: String(h._id ?? h.id), asset: h.asset, name: ASSETS[h.asset]?.name ?? h.asset, qty: h.qty, buyPrice: h.buyPrice, buyDate: h.buyDate,
    exchange: h.exchange ?? '', notes: h.notes ?? '', source: h.source ?? 'manual',
    cost, price, value, pnl, pnlPct: pnl == null || cost <= 0 ? null : pnl / cost,
    priceAt: q?.at ?? null, priceSrc: q?.src ?? null, priceStale: !!q?.stale,
    ...(price == null ? { priceWhy: 'no price available right now' } : {}),
  };
}

/** Totals over the holdings that have a price (cost of unpriced rows is reported separately, not mixed in). */
export function totals(rows: Row[]) {
  const priced = rows.filter((r) => r.value != null);
  const cost = priced.reduce((a, r) => a + r.cost, 0);
  const value = priced.reduce((a, r) => a + (r.value as number), 0);
  const pnl = value - cost;
  return { holdings: rows.length, priced: priced.length, cost, value, pnl, pnlPct: cost > 0 ? pnl / cost : null, unpricedCost: rows.filter((r) => r.value == null).reduce((a, r) => a + r.cost, 0) };
}

/** Display quantity: 8 decimals for BTC (so lot sizes like 0.08347907 are not rounded), fewer for other assets. Trailing zeros dropped. */
export function qtyText(asset: string, q: number): string {
  if (!isFinite(q)) return '—';
  const n = asset === 'BTC' ? 8 : q >= 1 ? 4 : 6;
  return q.toFixed(n).replace(/\.?0+$/, '');
}

export interface AssetTotal {
  asset: string; name: string; holdings: number; qty: number; cost: number; avgCost: number | null;
  value: number | null; pnl: number | null; pnlPct: number | null; price: number | null; unpriced: number;
}

/** Per-asset totals: qty and cost over every lot, average cost = cost / qty, value and P/L over priced lots only. */
export function assetTotals(rows: Row[]): AssetTotal[] {
  const assets = [...new Set(rows.map((r) => r.asset))];
  return assets.map((asset) => {
    const all = rows.filter((r) => r.asset === asset);
    const priced = all.filter((r) => r.value != null);
    const qty = all.reduce((a, r) => a + r.qty, 0);
    const cost = all.reduce((a, r) => a + r.cost, 0);
    const pricedCost = priced.reduce((a, r) => a + r.cost, 0);
    const value = priced.reduce((a, r) => a + (r.value as number), 0);
    const pnl = priced.length ? value - pricedCost : null;
    return {
      asset, name: ASSETS[asset]?.name ?? asset, holdings: all.length, qty, cost,
      avgCost: qty > 0 ? cost / qty : null,
      value: priced.length ? value : null, pnl,
      pnlPct: pnl == null || pricedCost <= 0 ? null : pnl / pricedCost,
      price: priced[0]?.price ?? all[0]?.price ?? null,
      unpriced: all.length - priced.length,
    };
  });
}

export interface ExchangeTotal {
  exchange: string; holdings: number; qty: number; cost: number; avgCost: number | null;
  value: number | null; pnl: number | null; pnlPct: number | null;
}

/** Per-exchange subtotals (same math as assetTotals: qty and cost over every lot, value and P/L over priced lots). */
export function exchangeTotals(rows: Row[]): ExchangeTotal[] {
  const names = [...new Set(rows.map((r) => r.exchange || '—'))];
  return names.map((exchange) => {
    const all = rows.filter((r) => (r.exchange || '—') === exchange);
    const priced = all.filter((r) => r.value != null);
    const qty = all.reduce((a, r) => a + r.qty, 0);
    const cost = all.reduce((a, r) => a + r.cost, 0);
    const pricedCost = priced.reduce((a, r) => a + r.cost, 0);
    const value = priced.reduce((a, r) => a + (r.value as number), 0);
    const pnl = priced.length ? value - pricedCost : null;
    return {
      exchange, holdings: all.length, qty, cost,
      avgCost: qty > 0 ? cost / qty : null,
      value: priced.length ? value : null, pnl,
      pnlPct: pnl == null || pricedCost <= 0 ? null : pnl / pricedCost,
    };
  }).sort((a, b) => a.exchange.localeCompare(b.exchange));
}

/** Live headline for the Crypto page. Always 8 decimal places; the qty is the caller's sum, never a fixed figure. */
export function btcOwnedLine(qty: number): string {
  if (!isFinite(qty) || qty <= 0) return "";
  return `You own ${qty.toFixed(8)} BTC`;
}
