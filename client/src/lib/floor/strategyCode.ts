/**
 * Desk tag strategy IDs (v9 floor): one stable 4-character ID per strategy FAMILY. The version is ignored, so every
 * version of a strategy shares one ID (wolfe_wave@1.0.0 and wolfe_wave@1.1 are both WLFW; cipher_confluence and
 * cipher_confluence_v1_1 are both CIPH). A desk shows just that ID, whatever versions its trades run.
 * The mapping is documented in docs/floor/strategy-ids.md; keep the two in step. Display only.
 */
export const STRATEGY_CODES: Readonly<Record<string, string>> = {
  base_breakout: 'BRKO',
  pullback_rsi2: 'PRSI',
  pead: 'PEAD',
  cipher_confluence: 'CIPH',
  range_reversion: 'RNGR',
  double7_pullback: 'DBL7',
  high52_momentum: 'HI52',
  wolfe_wave: 'WLFW',
  // bench candidates (docs/strategy-scouting.md): hidden until promoted to a desk
  ibs_reversion: 'IBSR',
  turtle_breakout: 'TRTL',
  rs_line_high: 'RSHI',
  value_return: 'VRTN',
  value_return_short: 'VRTS',
  two_shelf_short: 'TSHS',
  two_shelf_long: 'TSHL',
  // intraday "_live" bench versions (docs/INTRADAY-TRIGGER-SPEC.md)
  value_return_live: 'VRNL',
  value_return_short_live: 'VRSL',
  two_shelf_short_live: 'TSSL',
  two_shelf_long_live: 'TSLL',
  turtle_breakout_live: 'TRLL',
  high52_live: 'HI5L',
  session_model: 'SESM',
  alab_channel: 'ALCH',
  portfolio_alloc: 'PALC',
}

/** The family of a strategy id: lower case, without an `@version` and without a trailing `_v1`, `_v1_1`, `-v2.0` etc. */
export function strategyFamily(id: string): string {
  let s = String(id ?? '').trim().toLowerCase()
  s = s.replace(/@.*$/, '')
  s = s.replace(/[_-]v\d+(?:[._]\d+)*$/, '')
  return s
}

const RESERVED = new Set(Object.values(STRATEGY_CODES))
/** An unknown family: a stable code from its letters (first letter, then consonants, then digits/vowels), 4 chars. */
function derive(fam: string): string {
  const al = fam.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!al) return 'STRT'
  const cons = al.slice(1).replace(/[AEIOU]/g, '')
  let c = (al[0] + cons + al.slice(1)).replace(/(.)\1+/g, '$1')
  c = (c + 'XXXX').slice(0, 4)
  if (!RESERVED.has(c)) return c
  // collision with a mapped code: replace the last char with a stable checksum digit
  let h = 0; for (const ch of fam) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return c.slice(0, 3) + String(h % 10)
}

/** The 4-character ID shown on a desk tag for a strategy id (any version). */
export function strategyCode(id: string): string {
  const fam = strategyFamily(id)
  return STRATEGY_CODES[fam] ?? derive(fam)
}
