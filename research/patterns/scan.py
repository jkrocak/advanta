"""Pattern scan, step 2: read the volume-profile state of every stock on monthly, weekly and daily bars.

Read-only research. Describes WHERE price sits against its own volume profile, as of each bar, using only
bars up to that bar. It never computes what happened next (no returns, no outcomes), so it cannot tune
anything. Rules are fixed and versioned (STATES_VERSION); thresholds were set by reasoning, not by results.

Input:  ~/lquid-patterns/data/<SYMBOL>.json (from fetch.py)
Output: ~/lquid-patterns/runs/<YYYY-MM-DD>.json and ~/lquid-patterns/runs/latest.json
        (served read-only to the app's Patterns page by GET /api/lquid/patterns)

Usage:  python3 -I research/patterns/scan.py
Spec:   docs/PATTERN-SCAN.md
"""
import bisect, datetime as dt, json, os, statistics, sys, time
from collections import Counter, OrderedDict, defaultdict

STATES_VERSION = 'pattern_states@0.1.0'
HOME = os.path.expanduser('~/lquid-patterns')
DATA, RUNS = os.path.join(HOME, 'data'), os.path.join(HOME, 'runs')

# Windows match the floor card views (Day 64, Week 100, Month 40 bars).
WIN = {'M': 40, 'W': 100, 'D': 64}
DAILY_STEP = 5            # history: read the daily state every 5th session (today is always read)
BINS = 24                 # profile rows, like TradingView's default
VALUE_AREA = 0.70         # share of volume in the value area
SHELF_MIN = 0.50          # a shelf is a local peak row with at least 50% of the busiest row's volume
THIN = 0.25               # a row is "thin" under 25% of the busiest row
ACCEPTED = 0.50           # volume "built" at the close: the close's row has at least 50% of the busiest row
PROBE_BARS = 3            # a probe outside value lasts at most 3 bars
EXTENDED_R = 0.35         # extended: the nearest shelf is at least 35% of the window's range away
EXTENDED_THIN = 0.60      # ...and at least 60% of the rows in between are thin
EXTENDED_FAST = 0.25      # ...and the move off that shelf took at most a quarter of the window (a ramp, not a slow trend)
BREAK_THIN = 0.50         # shelf break: at least half the rows down (or up) to the next shelf are thin
COMPOSITE_MAX = 1500      # windows averaged into one composite shape
EXAMPLES = 3              # real stocks shown per state and timeframe

# Families shown on the page. "lean" is the hypothesis a strategy would test forward. It is NOT measured here.
LABELS = OrderedDict([
    ('extended_up',   dict(family='Extended over a shelf', side='up',   lean='down', text='Ramped far above value fast, on thin volume, with mostly thin rows down to the nearest shelf (ARM at its top).')),
    ('extended_down', dict(family='Extended over a shelf', side='down', lean='up',   text='Fell far below value fast, on thin volume, with mostly thin rows up to the nearest shelf.')),
    ('probe_high',    dict(family='Thin push',             side='up',   lean='down', text='Just pushed above value (3 bars or less) and volume is not building there.')),
    ('probe_low',     dict(family='Thin push',             side='down', lean='up',   text='Just dipped below value (3 bars or less) and volume is not building there.')),
    ('failed_high',   dict(family='Failed push',           side='up',   lean='down', text='A thin push above value has already closed back inside value (AON at its high).')),
    ('failed_low',    dict(family='Failed push',           side='down', lean='up',   text='A thin dip below value has already closed back inside value (AON at its low).')),
    ('break_down',    dict(family='Shelf break',           side='down', lean='down', text='Was sitting on a shelf, closed below it, with thin rows down to the next shelf.')),
    ('break_up',      dict(family='Shelf break',           side='up',   lean='up',   text='Was sitting at a shelf, closed above it, with thin rows up to the next shelf.')),
    ('accepted_high', dict(family='Accepted',              side='up',   lean='up',   text='Above value and volume is building at the new prices (the move is being accepted).')),
    ('accepted_low',  dict(family='Accepted',              side='down', lean='down', text='Below value and volume is building at the lower prices.')),
    ('edge_high',     dict(family='Outside value, mixed',  side='up',   lean=None,   text='Above value, neither thin nor clearly accepted.')),
    ('edge_low',      dict(family='Outside value, mixed',  side='down', lean=None,   text='Below value, neither thin nor clearly accepted.')),
    ('in_value',      dict(family='Inside value',          side=None,   lean=None,   text='Inside the value area: the balanced, usual state.')),
])


# ---------- data ----------

def load(path):
    r = json.load(open(path))['chart']['result'][0]
    q = r['indicators']['quote'][0]
    out = []
    for i, t in enumerate(r['timestamp']):
        o, h, l, c, v = q['open'][i], q['high'][i], q['low'][i], q['close'][i], q['volume'][i] or 0
        if None in (o, h, l, c) or h <= 0:
            continue
        out.append(dict(d=dt.datetime.fromtimestamp(t, dt.timezone.utc).date().isoformat(), o=o, h=max(h, o, c), l=min(l, o, c), c=c, v=v))
    # same-day duplicates: keep the last
    seen = OrderedDict((b['d'], b) for b in out)
    return list(seen.values())


def resample(bars, key):
    g = OrderedDict()
    for b in bars:
        k = key(b['d'])
        x = g.get(k)
        if x is None:
            g[k] = dict(b)
        else:
            x['h'] = max(x['h'], b['h']); x['l'] = min(x['l'], b['l']); x['c'] = b['c']; x['v'] += b['v']; x['d'] = b['d']
    return list(g.values())


def timeframes(daily, last_complete_week, last_complete_month):
    wk = resample(daily, lambda d: dt.date.fromisoformat(d).isocalendar()[:2])
    mo = resample(daily, lambda d: d[:7])
    wk = [b for b in wk if b['d'] <= last_complete_week]
    mo = [b for b in mo if b['d'][:7] <= last_complete_month]
    return {'M': mo, 'W': wk, 'D': daily}


# ---------- profile and state ----------

def profile(win):
    lo = min(b['l'] for b in win); hi = max(b['h'] for b in win)
    if hi <= lo:
        return None
    step = (hi - lo) / BINS
    up = [0.0] * BINS; dn = [0.0] * BINS
    for b in win:
        a = min(BINS - 1, int((b['l'] - lo) / step)); z = min(BINS - 1, int((b['h'] - lo) / step))
        share = b['v'] / (z - a + 1)
        row = up if b['c'] >= b['o'] else dn
        for k in range(a, z + 1):
            row[k] += share
    tot = [u + d for u, d in zip(up, dn)]
    if sum(tot) <= 0:
        return None
    poc = max(range(BINS), key=lambda k: tot[k])
    L = R = poc; s = tot[poc]; T = sum(tot)
    while s < VALUE_AREA * T:
        nl = tot[L - 1] if L > 0 else -1.0; nr = tot[R + 1] if R < BINS - 1 else -1.0
        if nr >= nl:
            R += 1; s += tot[R]
        else:
            L -= 1; s += tot[L]
    pk = tot[poc]
    shelves = [k for k in range(BINS) if tot[k] >= SHELF_MIN * pk and (k == 0 or tot[k] >= tot[k - 1]) and (k == BINS - 1 or tot[k] > tot[k + 1])]
    return dict(lo=lo, hi=hi, step=step, up=up, dn=dn, tot=tot, poc=poc, vaL=L, vaR=R, shelves=shelves)


def row_of(p, price):
    return max(0, min(BINS - 1, int((price - p['lo']) / p['step'])))


def zone_of(p, k):
    return 'above' if k > p['vaR'] else 'below' if k < p['vaL'] else 'in'


def thin_share(p, k_from, k_to):
    """Share of thin rows strictly between two rows."""
    a, b = sorted((k_from, k_to))
    rows = p['tot'][a + 1:b]
    if not rows:
        return 1.0
    return sum(1 for r in rows if r < THIN * p['tot'][p['poc']]) / len(rows)


def state(win):
    p = profile(win)
    if p is None:
        return None
    pk = p['tot'][p['poc']]
    rows = [row_of(p, b['c']) for b in win]
    k = rows[-1]
    zone = zone_of(p, k)
    run = 0
    for kk in reversed(rows):
        if zone_of(p, kk) != zone:
            break
        run += 1
    rel = p['tot'][k] / pk
    below = [s for s in p['shelves'] if s < k]
    above = [s for s in p['shelves'] if s > k]
    m = dict(zone=zone, run=run, rel=round(rel, 3), poc_r=round((p['poc'] - k) / BINS, 3),
             shelf_below_r=round((max(below) - k) / BINS, 3) if below else None,
             shelf_above_r=round((min(above) - k) / BINS, 3) if above else None,
             shelves=len(p['shelves']), buy=round(sum(p['up']) / (sum(p['tot'])), 3))

    def fast(at_shelf):
        """The last close at the shelf was recent: the move away from it took at most EXTENDED_FAST of the window."""
        for j in range(len(rows) - 1, -1, -1):
            if at_shelf(rows[j]):
                return (len(rows) - 1 - j) <= EXTENDED_FAST * len(rows)
        return False

    def label():
        # 1. shelf break: within the last 3 bars a close sat at/above a shelf and now we are below it (or mirrored)
        for s in p['shelves']:
            if k < s and any(r >= s for r in rows[-4:-1]):
                nxt = [t for t in p['shelves'] if t < k]
                target = max(nxt) if nxt else (p['poc'] if p['poc'] < k else None)
                if target is not None and thin_share(p, k, target) >= BREAK_THIN:
                    return 'break_down'
            if k > s and any(r <= s for r in rows[-4:-1]):
                nxt = [t for t in p['shelves'] if t > k]
                target = min(nxt) if nxt else (p['poc'] if p['poc'] > k else None)
                if target is not None and thin_share(p, k, target) >= BREAK_THIN:
                    return 'break_up'
        if zone == 'above':
            near = max(below) if below else p['poc']
            if rel < THIN and (k - near) / BINS >= EXTENDED_R and thin_share(p, k, near) >= EXTENDED_THIN and fast(lambda r: r <= near):
                return 'extended_up'
            if rel < THIN and run <= PROBE_BARS:
                return 'probe_high'
            if rel >= ACCEPTED:
                return 'accepted_high'
            return 'edge_high'
        if zone == 'below':
            near = min(above) if above else p['poc']
            if rel < THIN and (near - k) / BINS >= EXTENDED_R and thin_share(p, k, near) >= EXTENDED_THIN and fast(lambda r: r >= near):
                return 'extended_down'
            if rel < THIN and run <= PROBE_BARS:
                return 'probe_low'
            if rel >= ACCEPTED:
                return 'accepted_low'
            return 'edge_low'
        # inside value: did a thin push outside value just fail?
        for r in rows[-1 - PROBE_BARS:-1]:
            if zone_of(p, r) == 'above' and p['tot'][r] < THIN * pk:
                return 'failed_high'
            if zone_of(p, r) == 'below' and p['tot'][r] < THIN * pk:
                return 'failed_low'
        return 'in_value'

    m['label'] = label()
    return m, p


def normalized(win, p):
    """Window in 'fraction of the view' units: price 0 = window low, 1 = window high; volume / window median."""
    lo, hi = p['lo'], p['hi']; R = hi - lo
    med = statistics.median([b['v'] for b in win]) or 1
    f = lambda x: round((x - lo) / R, 4)
    bars = [[f(b['o']), f(b['h']), f(b['l']), f(b['c']), round(b['v'] / med, 3)] for b in win]
    pk = p['tot'][p['poc']]
    prof = [[round(u / pk, 3), round(d / pk, 3)] for u, d in zip(p['up'], p['dn'])]
    return bars, prof


# ---------- run ----------

def main():
    t0 = time.time()
    files = sorted(f for f in os.listdir(DATA) if f.endswith('.json'))
    if not files:
        sys.exit('no data: run research/patterns/fetch.py first')
    series = {}
    for f in files:
        try:
            series[f[:-5]] = load(os.path.join(DATA, f))
        except Exception as e:
            print('skip', f, e)
    last_day = max(b[-1]['d'] for b in series.values() if b)
    ld = dt.date.fromisoformat(last_day)
    nxt = ld + dt.timedelta(days=1)
    while nxt.weekday() >= 5:
        nxt += dt.timedelta(days=1)
    week_done = nxt.isocalendar()[:2] != ld.isocalendar()[:2]
    month_done = nxt.month != ld.month
    lcw = last_day if week_done else (ld - dt.timedelta(days=ld.weekday() + 1)).isoformat()
    lcm = last_day[:7] if month_done else (ld.replace(day=1) - dt.timedelta(days=1)).isoformat()[:7]

    counts = {tf: Counter() for tf in WIN}
    occ = {tf: defaultdict(list) for tf in WIN}     # label -> [(sym, idx)]
    today = {}
    combo_hist = Counter()
    align_hist = Counter()
    tfs_by_sym = {}
    for sym, daily in series.items():
        tfs = timeframes(daily, lcw, lcm)
        tfs_by_sym[sym] = tfs
        labels = {}
        for tf, bars in tfs.items():
            n = WIN[tf]
            idxs = range(n - 1, len(bars))
            if tf == 'D':
                idxs = sorted(set(list(range(n - 1, len(bars), DAILY_STEP)) + [len(bars) - 1])) if len(bars) >= n else []
            lab = {}
            for i in idxs:
                st = state(bars[i - n + 1:i + 1])
                if not st:
                    continue
                m, _ = st
                lab[i] = m['label']
                counts[tf][m['label']] += 1
                occ[tf][m['label']].append((sym, i))
                if i == len(bars) - 1:
                    today.setdefault(sym, {})[tf] = dict(m, date=bars[i]['d'], close=round(bars[i]['c'], 2))
            labels[tf] = lab
        # alignment over history: each sampled daily date with the last completed week and month at that date
        dd = [b['d'] for b in tfs['D']]
        wd = [b['d'] for b in tfs['W']]; md = [b['d'] for b in tfs['M']]
        for i, lab_d in labels.get('D', {}).items():
            d = dd[i]
            wi = bisect.bisect_right(wd, d) - 1; mi = bisect.bisect_right(md, d) - 1
            lw = labels['W'].get(wi); lm = labels['M'].get(mi)
            if lw is None or lm is None:
                continue
            combo_hist[(lm, lw, lab_d)] += 1
            align_hist[alignment(lm, lw, lab_d)] += 1

    # composites: deterministic, evenly spaced sample of up to COMPOSITE_MAX windows per label and timeframe
    composites = {tf: {} for tf in WIN}
    examples = {tf: {} for tf in WIN}
    for tf in WIN:
        n = WIN[tf]
        for label, lst in occ[tf].items():
            stride = max(1, len(lst) // COMPOSITE_MAX)
            sample = lst[::stride][:COMPOSITE_MAX]
            cols = [[[] for _ in range(5)] for _ in range(n)]
            prof = [[0.0, 0.0] for _ in range(BINS)]
            for sym, i in sample:
                win = tfs_by_sym[sym][tf][i - n + 1:i + 1]
                st = state(win)
                if not st:
                    continue
                bars, pr = normalized(win, st[1])
                for j, b in enumerate(bars):
                    for c in range(5):
                        cols[j][c].append(b[c])
                for j in range(BINS):
                    prof[j][0] += pr[j][0]; prof[j][1] += pr[j][1]
            ns = len(sample)
            composites[tf][label] = dict(
                n=len(lst), sampled=ns,
                bars=[[round(statistics.median(cols[j][c]), 4) if cols[j][c] else None for c in range(5)] for j in range(n)],
                profile=[[round(a / ns, 3), round(b / ns, 3)] for a, b in prof] if ns else [])
        # today's real examples: the clearest cases per label (thinnest row for thin states, busiest for accepted)
        by_label = defaultdict(list)
        for sym, t in today.items():
            if tf in t:
                by_label[t[tf]['label']].append(sym)
        for label, syms in by_label.items():
            key = (lambda s: -today[s][tf]['rel']) if label.startswith('accepted') else (lambda s: today[s][tf]['rel'])
            pick = sorted(syms, key=lambda s: (key(s), s))[:EXAMPLES]
            ex = []
            for s in pick:
                win = tfs_by_sym[s][tf][-n:]
                st = state(win)
                bars, pr = normalized(win, st[1])
                ex.append(dict(symbol=s, date=win[-1]['d'], lo=round(st[1]['lo'], 2), hi=round(st[1]['hi'], 2), bars=bars, profile=pr))
            examples[tf][label] = dict(symbols=sorted(syms), shown=ex)

    today_align = {s: alignment(t.get('M', {}).get('label'), t.get('W', {}).get('label'), t.get('D', {}).get('label')) for s, t in today.items()}
    out = dict(
        version=STATES_VERSION, runAt=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
        asOf=dict(daily=last_day, week=lcw, month=lcm), source='Yahoo chart API, daily bars (10y), weekly and monthly built from daily',
        stocks=len(series), windows=WIN, dailyStep=DAILY_STEP,
        thresholds=dict(bins=BINS, valueArea=VALUE_AREA, shelfMin=SHELF_MIN, thin=THIN, accepted=ACCEPTED, probeBars=PROBE_BARS,
                        extendedR=EXTENDED_R, extendedThin=EXTENDED_THIN, extendedFast=EXTENDED_FAST, breakThin=BREAK_THIN),
        labels=LABELS,
        counts={tf: dict(counts[tf]) for tf in WIN},
        alignmentHistory=dict(align_hist),
        topCombos=[dict(M=k[0], W=k[1], D=k[2], n=v) for k, v in combo_hist.most_common(25)],
        composites=composites, examples=examples,
        today={s: dict(M=t.get('M'), W=t.get('W'), D=t.get('D'), align=today_align[s]) for s, t in sorted(today.items())},
        seconds=round(time.time() - t0, 1),
    )
    os.makedirs(RUNS, exist_ok=True)
    body = json.dumps(out, separators=(',', ':'))
    open(os.path.join(RUNS, f'{last_day}.json'), 'w').write(body)
    open(os.path.join(RUNS, 'latest.json'), 'w').write(body)
    print(f"{STATES_VERSION}: {len(series)} stocks as of {last_day} (week {lcw}, month {lcm}) in {out['seconds']} s, {len(body)//1024} KB")
    for tf in WIN:
        tot = sum(counts[tf].values())
        print(f'  {tf}: ' + ', '.join(f'{k} {v * 100 / tot:.1f}%' for k, v in counts[tf].most_common()))
    print('  alignment (history):', dict(align_hist))
    print('  alignment (today):', dict(Counter(today_align.values())))


def alignment(m, w, d):
    """Descriptive only: do the three timeframes' hypothesised leans agree?"""
    leans = [LABELS[x]['lean'] if x in LABELS else None for x in (m, w, d)]
    ups, downs = leans.count('up'), leans.count('down')
    if ups and downs:
        return 'conflict'
    if ups == 3 or downs == 3:
        return 'aligned_' + ('up' if ups else 'down')
    if ups == 2 or downs == 2:
        return 'leaning_' + ('up' if ups else 'down')
    if ups == 1 or downs == 1:
        return 'single_' + ('up' if ups else 'down')
    return 'quiet'


if __name__ == '__main__':
    main()
