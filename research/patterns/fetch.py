"""Pattern scan, step 1: download daily bars for the LQUID universe (read-only research).

Public Yahoo chart API, the same source the app uses. One call per stock, polite spacing,
backs off on HTTP 429. Saves raw JSON to ~/lquid-patterns/data/<SYMBOL>.json (outside the repo).
Never touches the database, the API or the live app.

Usage:  python3 -I research/patterns/fetch.py [--only AON,ARM] [--range 10y]
"""
import json, os, re, sys, time, urllib.request, urllib.error

HOME = os.path.expanduser('~/lquid-patterns')
DATA = os.path.join(HOME, 'data')
UA = 'Mozilla/5.0 (lquid research)'
SPACING = 1.2  # seconds between calls


def universe(repo):
    src = open(os.path.join(repo, 'server/src/lquid/universe.ts')).read()
    base = re.search(r'UNIVERSE_BASE: string\[\] = (\[.*?\]);', src, re.S).group(1)
    added = re.search(r'UNIVERSE_ADDED: .*? = (\[\[.*?\]\]);', src, re.S).group(1)
    return json.loads(base) + [row[0] for row in json.loads(added)]


def fetch(sym, rng):
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range={rng}&interval=1d&events=div%2Csplit'
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=25) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 2:
                raise
            time.sleep(15 if attempt == 0 else 45)


def main():
    repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    args = sys.argv[1:]
    rng = args[args.index('--range') + 1] if '--range' in args else '10y'
    syms = args[args.index('--only') + 1].split(',') if '--only' in args else universe(repo)
    os.makedirs(DATA, exist_ok=True)
    ok, failed = 0, []
    for i, s in enumerate(syms):
        try:
            raw = fetch(s, rng)
            json.loads(raw)['chart']['result'][0]['timestamp']  # sanity check
            open(os.path.join(DATA, f'{s}.json'), 'wb').write(raw)
            ok += 1
        except Exception as e:  # keep going; report at the end
            failed.append(f'{s}: {e}')
        if (i + 1) % 50 == 0:
            print(f'{i + 1}/{len(syms)} done ({ok} ok, {len(failed)} failed)', flush=True)
        time.sleep(SPACING)
    print(f'finished: {ok} ok, {len(failed)} failed')
    for f in failed:
        print('  failed', f)


if __name__ == '__main__':
    main()
