"""Shelf follow-up (LQ-7, Jeremy Dec 18): after a stock comes down to its 3-year volume shelf, what happens next?

Research only; nothing trades. Rules fixed before any outcome was computed; results split older (before 2022) and
recent (2022 on). Same profile and shelf rules as shelf_study.py / scan.py.

Arrivals at the 3-year shelf, timed two ways (same shelf, 3 years of history):
  M: monthly bars, 36-bar window.  W: weekly bars, 156-bar window.
  Arrival = close inside the shelf or within 0.5 ATR of its top, the previous bar was above that, and a close at least
  2 ATR above the shelf top in the last year (it came down from above). One arrival per stock per year (M) / half-year (W).
  Barriers use the MONTHLY ATR at the arrival (one scale for the same shelf).

Outcomes on daily closes for the next 252 sessions:
  up first   = a close above shelf top + 1 monthly ATR before a close below shelf bottom - 0.5 monthly ATR
  down first = the reverse;  sideways = neither within a year.
  Baseline: the same two barriers (in % of price) applied to the same stock's other dates (every 20th session),
  so the stock's own drift and volatility are the comparison, not the market's.
  Range room: while still inside, round trips from the bottom third of the shelf to the top third.
  Breakouts (up first): from the breakout close, a trailing stop 1 monthly ATR under the highest close, 252 sessions max.
  Sideways length: sessions until the first barrier.

Volume (bars of the arrival timeframe):
  falling volume into the shelf = mean volume of the last 3 bars < 0.8 x mean of the 3 bars before.
  divergence above the shelf (monthly and weekly, price 1+ ATR above its shelf) = close above the close 3 bars ago
  and the same falling-volume test; outcome = touched the shelf within the horizon (12 months / 26 weeks).

Usage: python3 -I research/patterns/shelf_followup.py [--json out.json]
"""
import bisect, json, os, statistics, sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scan  # noqa: E402
import shelf_study as S  # noqa: E402

WIN = {'M': 36, 'W': 156}
COOL = {'M': 12, 'W': 26}
LOOK = {'M': 12, 'W': 52}
DAYS = 252
UP_ATR, DN_ATR, AT, FROM = 1.0, 0.5, 0.5, 2.0
VOL_FALL = 0.8
TRAIL_ATR = 1.0
BASE_STEP = 20


def mean(x):
    return sum(x) / len(x) if x else float('nan')


def vol_falling(bars, i):
    if i < 6:
        return None
    a = mean([b['v'] for b in bars[i - 2:i + 1]]); p = mean([b['v'] for b in bars[i - 5:i - 2]])
    return a < VOL_FALL * p if p > 0 else None


def first_hit(closes, up, dn):
    """index of first close >= up ('up') or <= dn ('down'), else None."""
    for j, c in enumerate(closes):
        if c >= up:
            return 'up', j
        if c <= dn:
            return 'down', j
    return 'side', len(closes)


def run():
    series, tfs_by_sym, last_day = S.load_all()
    mm = {}  # market mean daily forward returns at 126 / 252 sessions, by date
    for h in (126, 252):
        acc = defaultdict(list)
        for t in tfs_by_sym.values():
            d = t['D']
            for i in range(len(d) - h):
                acc[d[i]['d']].append(d[i + h]['c'] / d[i]['c'] - 1)
        mm[h] = {k: mean(v) for k, v in acc.items()}
    events = []
    for sym, t in tfs_by_sym.items():
        daily = t['D']; dd = [b['d'] for b in daily]; dc = [b['c'] for b in daily]
        mb = t['M']; mA = S.atr(mb); md = [b['d'] for b in mb]
        for tf in ('M', 'W'):
            bars = t[tf]; A = S.atr(bars); n = WIN[tf]; last_ev = -10 ** 9
            for i in range(n, len(bars)):
                if A[i] is None or i - last_ev < COOL[tf]:
                    continue
                f = S.features(bars[i - n + 1:i + 1], A[i])
                if not f:
                    continue
                c = bars[i]['c']
                if not (f['bot'] <= c <= f['top'] + AT * A[i]):
                    continue
                if bars[i - 1]['c'] <= f['top'] + AT * A[i]:
                    continue
                if not any(b['c'] >= f['top'] + FROM * A[i] for b in bars[max(0, i - LOOK[tf]):i]):
                    continue
                k = bisect.bisect_right(dd, bars[i]['d']) - 1
                if k < 0 or k + DAYS >= len(daily):
                    continue
                mi = bisect.bisect_right(md, bars[i]['d']) - 1
                if tf == 'W':
                    mi -= 1  # last COMPLETED month before the weekly arrival
                aM = mA[mi] if mi >= 0 and mA[mi] else None
                if not aM:
                    continue
                last_ev = i
                T, B = f['top'], f['bot']
                up, dn = T + UP_ATR * aM, B - DN_ATR * aM
                fut = dc[k + 1:k + 1 + DAYS]
                res, j = first_hit(fut, up, dn)
                # baseline: same barriers in % of price on this stock's other dates
                upp, dnp = up / c - 1, dn / c - 1
                hits = []
                for q in range(0, len(daily) - DAYS, BASE_STEP):
                    if abs(q - k) < DAYS:
                        continue
                    r0, _ = first_hit(dc[q + 1:q + 1 + DAYS], dc[q] * (1 + upp), dc[q] * (1 + dnp))
                    hits.append(r0)
                # range room while inside (before the first barrier)
                inside = fut[:j] if res != 'side' else fut
                lo3, hi3 = B + (T - B) / 3, T - (T - B) / 3
                trips, state = 0, None
                for x in inside:
                    if x <= lo3:
                        state = 'low'
                    elif x >= hi3 and state == 'low':
                        trips += 1; state = 'high'
                ev = dict(tf=tf, sym=sym, d=bars[i]['d'], per=S.period(bars[i]['d']), res=res, days=j,
                          base_up=hits.count('up') / len(hits) if hits else float('nan'),
                          base_dn=hits.count('down') / len(hits) if hits else float('nan'),
                          width=T / B - 1, trips=trips, inside_days=len(inside),
                          volfall=vol_falling(bars, i), strength=f['strength'],
                          r126=dc[k + 126] / c - 1, r252=dc[k + 252] / c - 1,
                          x126=dc[k + 126] / c - 1 - mm[126].get(dd[k], 0), x252=dc[k + 252] / c - 1 - mm[252].get(dd[k], 0))
                if res == 'up':
                    b0 = k + 1 + j; hi = dc[b0]; exit_r = None
                    for q in range(b0 + 1, min(len(dc), b0 + 1 + DAYS)):
                        hi = max(hi, dc[q])
                        if dc[q] <= hi - TRAIL_ATR * aM:
                            exit_r = dc[q] / dc[b0] - 1; ev['trail_days'] = q - b0; break
                    if exit_r is None:
                        q = min(len(dc) - 1, b0 + DAYS); exit_r = dc[q] / dc[b0] - 1; ev['trail_days'] = q - b0
                    ev['trail_r'] = exit_r
                    back = next((q - b0 for q in range(b0 + 1, min(len(dc), b0 + 127)) if dc[q] < T), None)
                    ev['fell_back_6m'] = back is not None
                    ev['entry_to_exit'] = dc[b0] / c - 1 + 0  # move from arrival to breakout close
                events.append(ev)
    # divergence above the shelf (reuse shelf_study's sampled rows idea, on M and W windows of the main study)
    div = []
    for tf, n, h, st in (('M', 36, 12, 3), ('W', 100, 26, 6)):
        for sym, t in tfs_by_sym.items():
            bars = t[tf]; A = S.atr(bars)
            for i in range(n - 1, len(bars) - h, st):
                if A[i] is None or i < 6:
                    continue
                f = S.features(bars[i - n + 1:i + 1], A[i])
                if not f or f['dist'] < 1:
                    continue
                vf = vol_falling(bars, i)
                rising = bars[i]['c'] > bars[i - 3]['c']
                touched = min(b['l'] for b in bars[i + 1:i + h + 1]) <= f['top']
                div.append(dict(tf=tf, per=S.period(bars[i]['d']), dist=f['dist'], div=bool(rising and vf), rising=rising, touched=touched))
    return events, div, last_day


def report(events, div):
    out = {}
    for tf in ('M', 'W'):
        for per in ('older', 'recent', 'all'):
            ev = [e for e in events if e['tf'] == tf and (per == 'all' or e['per'] == per)]
            if not ev:
                continue
            n = len(ev)
            ups = [e for e in ev if e['res'] == 'up']; dns = [e for e in ev if e['res'] == 'down']; sd = [e for e in ev if e['res'] == 'side']
            long_side = [e for e in ev if e['days'] >= 126]
            vf = [e for e in ev if e['volfall']]; vn = [e for e in ev if e['volfall'] is False]
            out[f'{tf}_{per}'] = dict(
                n=n, stocks=len({e['sym'] for e in ev}),
                up=len(ups) / n, down=len(dns) / n, side=len(sd) / n,
                base_up=mean([e['base_up'] for e in ev]), base_down=mean([e['base_dn'] for e in ev]),
                med_days_to_leave=statistics.median([e['days'] for e in ev]),
                med_width=statistics.median([e['width'] for e in ev]),
                trips_per_event=mean([e['trips'] for e in ev]),
                trips_per_year_inside=mean([e['trips'] / max(1, e['inside_days']) * 252 for e in ev if e['inside_days'] >= 60]),
                r126=mean([e['r126'] for e in ev]), r252=mean([e['r252'] for e in ev]),
                x126=mean([e['x126'] for e in ev]), x252=mean([e['x252'] for e in ev]),
                med_x252=statistics.median([e['x252'] for e in ev]),
                win252=mean([e['r252'] > 0 for e in ev]),
                after_long_side=dict(n=len(long_side), up=mean([e['res'] == 'up' for e in long_side]), down=mean([e['res'] == 'down' for e in long_side])),
                breakout=dict(n=len(ups), trail_r=mean([e['trail_r'] for e in ups]), med_trail=statistics.median([e['trail_r'] for e in ups]) if ups else None,
                              trail_days=mean([e['trail_days'] for e in ups]), fell_back_6m=mean([e['fell_back_6m'] for e in ups])),
                volfall=dict(n=len(vf), up=mean([e['res'] == 'up' for e in vf]), down=mean([e['res'] == 'down' for e in vf]), x252=mean([e['x252'] for e in vf])),
                volnot=dict(n=len(vn), up=mean([e['res'] == 'up' for e in vn]), down=mean([e['res'] == 'down' for e in vn]), x252=mean([e['x252'] for e in vn])),
            )
    dv = []
    for tf in ('M', 'W'):
        for lo, hi in S.DIST_BUCKETS:
            for per in ('older', 'recent'):
                xs = [d for d in div if d['tf'] == tf and d['per'] == per and lo <= d['dist'] < hi and d['rising']]
                a = [d for d in xs if d['div']]; b = [d for d in xs if not d['div']]
                if len(a) >= 15:
                    dv.append(dict(tf=tf, dist=f'{lo}-{hi}', per=per, n_div=len(a), touch_div=mean([d['touched'] for d in a]), n_norm=len(b), touch_norm=mean([d['touched'] for d in b])))
    out['divergence'] = dv
    return out


if __name__ == '__main__':
    events, div, last_day = run()
    res = report(events, div)
    res['asOf'] = last_day
    res['examples'] = sorted([dict(sym=e['sym'], tf=e['tf'], d=e['d'], res=e['res'], days=e['days'], r252=round(e['r252'], 3)) for e in events if e['d'] >= '2024-01-01'], key=lambda x: x['d'])[-60:]
    if '--json' in sys.argv:
        json.dump(res, open(sys.argv[sys.argv.index('--json') + 1], 'w'), indent=1, default=str)
    print(json.dumps({k: v for k, v in res.items() if k not in ('examples',)}, indent=1, default=lambda x: round(x, 3) if isinstance(x, float) else str(x)))
