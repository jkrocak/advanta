"""Shelf study (LQ-7): when does price return to a volume shelf, and does it hold there?

Research only. Unlike scan.py this DOES look at what happened next, so the rules below were fixed before any
outcome was computed, and every result is reported separately for the older years (before 2022) and the recent
years (2022 on). A pattern counts only if it holds in both. Nothing here trades or feeds a strategy.

Same profile as scan.py (24 rows, each bar's volume spread over its high-low range; shelf = local peak row with at
least 50% of the busiest row; thin row = under 25% of it). Monthly and weekly bars are built from daily.

Questions (Jeremy, Dec 18, 2026):
  A. Price is above a shelf. Does it come back down to the shelf more often when there is little volume under
     price (thin rows between price and the shelf) than when there is support? Compared with how often ANY bar
     falls the same distance (in ATR) in the same time: the baseline.
  B. Price has come down to a shelf from above. Does it hold (no close well below the shelf) more often than the
     baseline, and does that depend on the shelf's strength and on whether there is anything underneath it?
  C. The scan's states (extended, break, failed push...): forward return against the market's average.
  D. Alignment: for daily arrivals at a shelf, does it help when the weekly and monthly closes also sit on a shelf?

Outcomes are measured as "excess return": the stock's return over the horizon minus the average return of all
stocks over the same dates, so the 10-year rise does not count as skill.

Usage: python3 -I research/patterns/shelf_study.py [--json out.json] [--now UNP,ALAB,DUK]
"""
import bisect, datetime as dt, json, math, os, statistics, sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scan  # noqa: E402  (profile, state, thresholds, data loading)

# ---- fixed before looking at outcomes ----
WIN = {'M': 36, 'W': 100, 'D': 64}      # monthly window = the agreed 3-year big shelf (36 monthly bars)
H = {'M': 12, 'W': 26, 'D': 40}         # horizon: a year, half a year, two months
STEP = {'M': 3, 'W': 6, 'D': 10}        # sample every Nth bar per stock so samples do not overlap much
SPLIT = '2022-01-01'                    # older years before, recent years from
ATR_N = 14
THIN_HIGH = 0.60                        # "nothing under price": at least 60% of rows between are thin (scan's extended rule)
THIN_LOW = 0.20                         # "supported": at most 20% thin
DIST_BUCKETS = [(1, 2), (2, 4), (4, 8), (8, 1e9)]   # distance above the shelf top, in ATR of that timeframe
CAME_FROM = 2.0                         # B: a close at least 2 ATR above the shelf top within the last H bars
AT_SHELF = 0.5                          # B: close inside the shelf or within 0.5 ATR of its top
BREAK = 0.5                             # B: "broke" = a close more than 0.5 ATR below the shelf bottom within H


def atr(bars, n=ATR_N):
    out = [None] * len(bars)
    trs = []
    for i, b in enumerate(bars):
        pc = bars[i - 1]['c'] if i else b['c']
        trs.append(max(b['h'] - b['l'], abs(b['h'] - pc), abs(b['l'] - pc)))
        if i >= n:
            out[i] = sum(trs[i - n + 1:i + 1]) / n
    return out


def shelf_zone(p, s):
    """Contiguous rows around shelf peak s that hold at least SHELF_MIN of the busiest row."""
    pk = p['tot'][p['poc']]; a = b = s
    while a > 0 and p['tot'][a - 1] >= scan.SHELF_MIN * pk:
        a -= 1
    while b < scan.BINS - 1 and p['tot'][b + 1] >= scan.SHELF_MIN * pk:
        b += 1
    return a, b


def thin_rows(p, a, b):
    """Share of thin rows in [a, b] inclusive (1.0 if empty)."""
    if b < a:
        return 1.0
    pk = p['tot'][p['poc']]
    rows = p['tot'][a:b + 1]
    return sum(1 for r in rows if r < scan.THIN * pk) / len(rows)


def features(win, a_now):
    """Read the shelf under the close. Returns None if no shelf below the close."""
    p = scan.profile(win)
    if p is None or not a_now:
        return None
    c = win[-1]['c']; k = scan.row_of(p, c)
    below = [s for s in p['shelves'] if s <= k]
    if not below:
        return None
    s = max(below)
    za, zb = shelf_zone(p, s)
    top = p['lo'] + (zb + 1) * p['step']; bot = p['lo'] + za * p['step']
    T = sum(p['tot'])
    nxt = [t for t in p['shelves'] if t < za]
    under_to = (shelf_zone(p, max(nxt))[1] + 1) if nxt else 0
    return dict(
        top=top, bot=bot,
        dist=(c - top) / a_now,
        thin_between=thin_rows(p, zb + 1, k - 1) if k - 1 >= zb + 1 else 0.0,
        strength=sum(p['tot'][za:zb + 1]) / T,      # share of all window volume in the shelf
        width=(zb - za + 1),
        under_thin=thin_rows(p, under_to, za - 1) if za - 1 >= under_to else 1.0,
        has_under=bool(nxt),
        n_below=len(nxt),
        label=scan.state(win)[0]['label'],
    )


def thin_cat(x):
    return 'thin' if x >= THIN_HIGH else 'supported' if x <= THIN_LOW else 'mixed'


def period(d):
    return 'older' if d < SPLIT else 'recent'


def load_all():
    files = sorted(f for f in os.listdir(scan.DATA) if f.endswith('.json'))
    series = {f[:-5]: scan.load(os.path.join(scan.DATA, f)) for f in files}
    last_day = max(b[-1]['d'] for b in series.values())
    ld = dt.date.fromisoformat(last_day)
    lcw = (ld - dt.timedelta(days=ld.weekday() + 1)).isoformat() if ld.weekday() < 4 else last_day
    lcm = (ld.replace(day=1) - dt.timedelta(days=1)).isoformat()[:7]
    return series, {s: scan.timeframes(b, lcw, lcm) for s, b in series.items()}, last_day


def market_mean(tfs_by_sym, tf):
    """Average forward return over H[tf] bars, by bar date, across all stocks."""
    acc = defaultdict(list)
    for tfs in tfs_by_sym.values():
        bars = tfs[tf]; h = H[tf]
        for i in range(len(bars) - h):
            acc[key(tf, bars[i]['d'])].append(bars[i + h]['c'] / bars[i]['c'] - 1)
    return {k: sum(v) / len(v) for k, v in acc.items()}


def key(tf, d):
    if tf == 'M':
        return d[:7]
    if tf == 'W':
        return dt.date.fromisoformat(d).isocalendar()[:2]
    return d


def run():
    series, tfs_by_sym, last_day = load_all()
    rows = []          # one per sampled bar: features + outcomes
    for tf in WIN:
        mm = market_mean(tfs_by_sym, tf)
        n, h, st = WIN[tf], H[tf], STEP[tf]
        for sym, tfs in tfs_by_sym.items():
            bars = tfs[tf]; A = atr(bars)
            for i in range(n - 1, len(bars) - h, st):
                if A[i] is None or A[i] <= 0:
                    continue
                f = features(bars[i - n + 1:i + 1], A[i])
                c = bars[i]['c']
                fut = bars[i + 1:i + h + 1]
                min_low = min(b['l'] for b in fut); min_close = min(b['c'] for b in fut)
                r = dict(tf=tf, sym=sym, d=bars[i]['d'], per=period(bars[i]['d']), atr=A[i],
                         ex=fut[-1]['c'] / c - 1 - mm.get(key(tf, bars[i]['d']), 0.0),
                         dd_low=(c - min_low) / A[i], dd_close=(c - min_close) / A[i])
                if f:
                    r.update(f)
                    r['touched'] = min_low <= f['top']
                    r['broke'] = min_close < f['bot'] - BREAK * A[i]
                    lookback = bars[max(0, i - h):i]
                    r['came_from_above'] = any(b['c'] >= f['top'] + CAME_FROM * A[i] for b in lookback)
                    r['at_shelf'] = f['bot'] <= c <= f['top'] + AT_SHELF * A[i]
                    r['brk_dist'] = (c - (f['bot'] - BREAK * A[i])) / A[i]
                    r['up2'] = max(b['h'] for b in fut) >= c + 2 * A[i]
                rows.append(r)
    return rows, tfs_by_sym, last_day


# ---------- reporting ----------

def baseline(rows, tf, per, d, field):
    """Share of ALL sampled bars (same timeframe and period) whose drawdown over the horizon reached d ATR."""
    xs = BASE[(tf, per, field)]
    return 1 - bisect.bisect_left(xs, d) / len(xs) if xs else float('nan')


BASE = {}


def build_base(rows):
    for tf in WIN:
        for per in ('older', 'recent'):
            for field in ('dd_low', 'dd_close'):
                BASE[(tf, per, field)] = sorted(r[field] for r in rows if r['tf'] == tf and r['per'] == per)


def pct(x):
    return f'{x * 100:.0f}%' if x == x else 'n/a'


def mean(xs):
    return sum(xs) / len(xs) if xs else float('nan')


def tstat(xs):
    if len(xs) < 3:
        return float('nan')
    sd = statistics.pstdev(xs)
    return mean(xs) / (sd / math.sqrt(len(xs))) if sd else float('nan')


def study_a(rows):
    """Return to the shelf, by distance and by support under price, vs the baseline of falling that far anyway."""
    out = []
    for tf in WIN:
        for lo, hi in DIST_BUCKETS:
            for cat in ('thin', 'mixed', 'supported'):
                cell = {}
                for per in ('older', 'recent'):
                    ev = [r for r in rows if r['tf'] == tf and r['per'] == per and 'dist' in r and lo <= r['dist'] < hi and thin_cat(r['thin_between']) == cat]
                    if not ev:
                        cell[per] = None; continue
                    rate = mean([r['touched'] for r in ev])
                    base = mean([baseline(rows, tf, per, r['dist'], 'dd_low') for r in ev])
                    cell[per] = dict(n=len(ev), stocks=len({r['sym'] for r in ev}), rate=rate, base=base, edge=rate - base, ex=mean([r['ex'] for r in ev]))
                out.append(dict(tf=tf, dist=f'{lo}-{hi if hi < 1e9 else "+"}', cat=cat, **cell))
    return out


def study_b(rows):
    """Arrived at a shelf from above: hold rate vs baseline, by strength and what is underneath."""
    out = []
    for tf in WIN:
        ev_all = [r for r in rows if r['tf'] == tf and r.get('at_shelf') and r.get('came_from_above')]
        strengths = sorted(r['strength'] for r in ev_all if r['per'] == 'older')
        if not strengths:
            continue
        t1, t2 = strengths[len(strengths) // 3], strengths[2 * len(strengths) // 3]
        groups = {
            'all': lambda r: True,
            'strong shelf (top third)': lambda r: r['strength'] >= t2,
            'weak shelf (bottom third)': lambda r: r['strength'] < t1,
            'rise above was thin': lambda r: thin_cat(r['thin_between']) == 'thin' or r['dist'] <= 0,
            'nothing underneath (thin below)': lambda r: r['under_thin'] >= THIN_HIGH,
            'support underneath': lambda r: r['under_thin'] <= THIN_LOW and r['has_under'],
        }
        for g, fn in groups.items():
            cell = {}
            for per in ('older', 'recent'):
                ev = [r for r in ev_all if r['per'] == per and fn(r)]
                if not ev:
                    cell[per] = None; continue
                hold = 1 - mean([r['broke'] for r in ev])
                base_hold = 1 - mean([baseline(rows, tf, per, r['brk_dist'], 'dd_close') for r in ev])
                cell[per] = dict(n=len(ev), stocks=len({r['sym'] for r in ev}), hold=hold, base=base_hold, edge=hold - base_hold,
                                 up2=mean([r['up2'] for r in ev]), ex=mean([r['ex'] for r in ev]), t=tstat([r['ex'] for r in ev]))
            out.append(dict(tf=tf, group=g, cut=(round(t1, 3), round(t2, 3)), **cell))
    return out


def study_c(rows):
    """Excess return after each scan state (all sampled bars)."""
    out = []
    for tf in WIN:
        for lab in scan.LABELS:
            cell = {}
            for per in ('older', 'recent'):
                ev = [r for r in rows if r['tf'] == tf and r['per'] == per and r.get('label') == lab]
                cell[per] = dict(n=len(ev), ex=mean([r['ex'] for r in ev]), t=tstat([r['ex'] for r in ev])) if ev else None
            out.append(dict(tf=tf, label=lab, lean=scan.LABELS[lab]['lean'], **cell))
    return out


def study_d(rows, tfs_by_sym):
    """Daily arrivals at a shelf: does it help when the weekly and monthly closes are also on a shelf?"""
    on = {}
    for r in rows:
        if r['tf'] in ('W', 'M') and 'at_shelf' in r:
            on.setdefault((r['sym'], r['tf']), []).append((r['d'], r['at_shelf'] or (0 <= r['dist'] <= 1)))
    for v in on.values():
        v.sort()

    def htf(sym, tf, d):
        v = on.get((sym, tf))
        if not v:
            return None
        j = bisect.bisect_right([x[0] for x in v], d) - 1
        return v[j][1] if j >= 0 and v[j][0] >= (dt.date.fromisoformat(d) - dt.timedelta(days=200 if tf == 'M' else 60)).isoformat() else None

    out = []
    ev_all = [r for r in rows if r['tf'] == 'D' and r.get('at_shelf') and r.get('came_from_above')]
    for r in ev_all:
        w, m = htf(r['sym'], 'W', r['d']), htf(r['sym'], 'M', r['d'])
        r['htf'] = None if w is None or m is None else int(w) + int(m)
    for cnt in (0, 1, 2):
        cell = {}
        for per in ('older', 'recent'):
            ev = [r for r in ev_all if r['per'] == per and r['htf'] == cnt]
            if not ev:
                cell[per] = None; continue
            hold = 1 - mean([r['broke'] for r in ev])
            base_hold = 1 - mean([baseline(rows, 'D', per, r['brk_dist'], 'dd_close') for r in ev])
            cell[per] = dict(n=len(ev), hold=hold, base=base_hold, edge=hold - base_hold, ex=mean([r['ex'] for r in ev]), t=tstat([r['ex'] for r in ev]))
        out.append(dict(htf_on_shelf=cnt, **cell))
    return out


def now_read(tfs_by_sym, syms):
    out = {}
    for s in syms:
        tfs = tfs_by_sym.get(s)
        if not tfs:
            continue
        o = {}
        for tf in WIN:
            bars = tfs[tf]
            if len(bars) < WIN[tf]:
                o[tf] = dict(note=f'only {len(bars)} bars, needs {WIN[tf]}'); continue
            A = atr(bars)
            win = bars[-WIN[tf]:]
            p = scan.profile(win)
            f = features(win, A[-1])
            c = bars[-1]['c']
            shelves = [round(p['lo'] + (k + 0.5) * p['step'], 2) for k in p['shelves']]
            o[tf] = dict(date=bars[-1]['d'], close=round(c, 2), atr=round(A[-1], 2), shelves=shelves,
                         poc=round(p['lo'] + (p['poc'] + 0.5) * p['step'], 2), label=scan.state(win)[0]['label'])
            if f:
                o[tf].update(shelf=[round(f['bot'], 2), round(f['top'], 2)], dist_atr=round(f['dist'], 2),
                             dist_pct=round(c / f['top'] - 1, 3), thin_between=round(f['thin_between'], 2),
                             strength=round(f['strength'], 3), under_thin=round(f['under_thin'], 2))
        out[s] = o
    return out


def main():
    args = sys.argv[1:]
    rows, tfs_by_sym, last_day = run()
    build_base(rows)
    res = dict(asOf=last_day, split=SPLIT, windows=WIN, horizons=H,
               samples={tf: {per: sum(1 for r in rows if r['tf'] == tf and r['per'] == per) for per in ('older', 'recent')} for tf in WIN},
               A=study_a(rows), B=study_b(rows), C=study_c(rows), D=study_d(rows, tfs_by_sym))
    syms = args[args.index('--now') + 1].split(',') if '--now' in args else ['UNP', 'ALAB', 'DUK']
    res['now'] = now_read(tfs_by_sym, syms)
    if '--json' in args:
        json.dump(res, open(args[args.index('--json') + 1], 'w'), indent=1, default=str)
    print(json.dumps(res['samples']))


if __name__ == '__main__':
    main()
