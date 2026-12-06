# SKEPTIC: the pre-trade check (skeptic_v1@1.0.0)

Paper only. Added Dec 6, 2026 (Jeremy agreed via Cappy). **This changes trading behavior**, so the reason, goal and exit are written here first ([CLAUDE.md](../CLAUDE.md) hard rule 3).

## Default is SHADOW (changed Dec 6, 2026, 3:3x PM CT)

Jeremy's direction: the check is for **learning**, not for excluding trades. Until someone presses **On** in the app, every verdict is logged and shown and **nothing is changed**: no veto, no shrink, no order, no position. That covers the six Monday Dec 7 orders (AAPL, AON, DOCU, PYPL, ICE, BNY) and every existing position. **On is forward-only:** the time **On** was pressed is stored, and an order created before it is judged and logged but never enforced. An env value (`LQUID_SKEPTIC`) can only make it stricter than the app setting (off beats shadow beats on); it can no longer turn enforcement on by itself. What the check would have done is measured in [STRATEGY-VARIANTS.md](STRATEGY-VARIANTS.md).

## Reason, goal, exit

- **Reason:** block or shrink buys into fresh bad news. The case that started it: the NVDA buy on Dec 4 (range_reversion 4h, 1:30 PM ET) came with a DOJ-subpoena headline two days old and the price already down about 11% over three days; a 10-Q delay headline landed an hour later and NVDA closed down 7.81%. The existing news veto let it through ("bad news absorbed").
- **Goal:** fewer event-driven losers. It never enlarges an order and never changes its direction or ticker; the worst it can do is make a trade smaller or skip it.
- **Exit:**
  1. **Kill switch, no env change:** Trades page, **Skeptic** tab, buttons **On / Shadow / Off** (stored in `lq_settings`, `_id: 'skeptic'`, with the time it was set; default Shadow when never set; API `POST /api/lquid/skeptic/mode {mode}`, login required). *Shadow* keeps logging and showing verdicts but changes nothing (use it to keep measuring while it is "off"). *Off* does nothing at all.
  2. **Env fallback (Jeremy sets):** `LQUID_SKEPTIC=off` or `shadow` in `server/.env`, then `scripts/lq api`. The stricter of the in-app setting and the env wins (off beats shadow beats on).
  3. **Revert the code:** `git revert -m 1 <merge sha>` (the merge is named in `/workspace/lquid-floor/DEPLOY-NOTES.md`), `scripts/lq deploy --fast`, `scripts/lq push`. Label before the merge: branch `lquid-mvp-pre-skeptic`. Or `scripts/lq rollback api` / `client`. The log collection `lq_skeptic_verdicts` and the `skeptic` field on orders stay (record, harmless).
- **Review point:** after **20 verdicts that were not PASS, or 2 weeks (Dec 20, 2026), whichever comes first**: for each VETO and REDUCE compare what the order would have done (price path from the signal price / open to now, or to its stop and target) with what happened to the orders that passed. Keep it if vetoed and reduced orders did worse than passed ones; if not, loosen the rule that fired or turn it off. Write the result in [LQUID-DAILY-LOG.md](LQUID-DAILY-LOG.md). The log has what is needed: `lq_skeptic_verdicts` (verdict, size multiplier, reasons, evidence, signal price, time).

## Where it runs (forward-only)

| Stage | When | What it can do |
|-------|------|----------------|
| **queue** | when a NEW order is created: nightly daily signals (`generateSignals`) and the hourly / 4h range sleeves (intraday service) | VETO: the order is recorded as `vetoed` and never placed. REDUCE: queued with the verdict and a size multiplier. |
| **fill** | in `fillPendingDaily`, shared by the morning open-fill job and the nightly fill step: just before a pending daily order is decided at the open | VETO: status `vetoed`, no fill. REDUCE: the size the rules chose is multiplied down (`skeptic reduce`). The live open price is an input. |

- It runs only on orders **not yet filled**. A filled order, a position, a past order and every existing strategy version are never touched or re-judged. The fill stage sees exactly the orders still pending at the open; that includes the six Monday Dec 7 orders created before the skeptic existed (AAPL, AON, DOCU, PYPL, ICE, BNY). They have not executed, so judging them is forward-only. Nothing is written to them until the open.
- The intraday range sleeves are checked once, when the order is created (their orders fill on the next bar).
- If both stages ran, the stricter verdict and the smaller size win. A stage that is off or shadow never applies the other stage's verdict (the switch always wins).
- Freed room (a veto) flows through the normal portfolio rules to other orders; no order ever gets more than its own rules and reservation allow.

## The inputs (all stored data, no new fetching)

1. **Headlines, last 72 h** before the decision, from `lq_news` (Nasdaq, Google News rolling top-up, SEC). Counted over 48 h and 72 h. Market round-ups (`broad`) are skipped. A headline counts as a hit only if it names the company or ticker. Law-firm "investor alert" solicitations are noise (never a hit). Keyword classes:
   - **Serious:** late filing / 10-Q delay (also "miss deadline … filing", NT 10-Q), restatement / material weakness / going concern, bankruptcy / delisting, probe / subpoena / investigation / DOJ / SEC action, guidance cut / profit warning, recall, CEO or CFO departure.
   - **Moderate:** lawsuit / litigation, analyst downgrade or target cut (not when the company is the broker), stock offering / dilution, generic delay.
2. **Earnings:** a report within 4 calendar days after the last completed session (`lq_earnings`; a report already out before the open that day does not count). If the calendar does not cover the period at all the output says **"no earnings data"**.
3. **Move against its own norm:** last completed bars plus the price at the decision (intraday signal price, or the live open at the fill). Normal = robust sigma (1.4826 × median absolute deviation) of the daily returns over the 60 sessions before the last 3, so one bad print cannot inflate it. 1-day, 3-day and gap z-scores. "Already falling" = z ≤ -2, or down 5% in a day, or 8% in three days.
4. **Liquidity:** 50-session average dollar volume.

## The rules (in this order; every reason is written out in plain English on the verdict)

**VETO** (mult 0), any of:
- a serious headline **and** the price is already falling;
- two or more different serious headlines at once;
- average dollar volume under $2M a day.

**REDUCE** (size × 0.5 unless noted), any of (the smallest multiplier wins, they do not stack):
- one serious headline, price not reacting yet;
- two moderate headlines, or one moderate headline with a falling price;
- a sharp drop (z ≤ -3, 1-day, 3-day or gap) with no serious headline (unexplained);
- earnings inside the 4-day window;
- average dollar volume under $25M a day;
- volatility spike: last-10-day sigma ≥ 2× its 60-session normal (× 0.75);
- **no news evidence** (× 0.75, see below).

**PASS** otherwise (full size). A PASS still records why ("no red flags: N headlines, none negative; …").

### No news evidence (never a silent pass)
News counts as missing when the ticker has **no stored headline in the last 14 days**, or the **newest stored story anywhere is more than 36 h old at the decision time** (the feed is stale). The verdict then says `no news evidence: <why>` as its reason. Rule chosen: **that alone trims by a quarter (REDUCE × 0.75); it never vetoes by itself** (a feed outage should not stop trading, but it should not look like "all clear" either) and it never undoes a stricter verdict. Not enough price history (under about 25 sessions) skips the move and liquidity checks and says so.

## What it can and cannot do (enforced in code)

- The only thing a verdict does to an order is `capShares(shares, verdict)` (`core/skeptic.ts`): a whole number in [0, shares]. A multiplier above 1, negative, NaN or missing never enlarges anything. The skeptic never sees or returns the side, ticker or price of an order. A VETO writes `status: 'vetoed'` with the reason (the same status the news veto uses; nothing is placed).
- Tests cover this (`core/skeptic.spec.ts`: fuzzed multipliers, every verdict in [0, 1], the fill decision, the intraday hook; `skeptic.spec.ts`; `openfill.spec.ts` for the real fill path).
- If the skeptic itself errors, the order is trimmed (REDUCE ×0.5, "skeptic error") instead of passing unchecked, and the error is logged.

## Where the verdict is stored and shown

- **On the order:** `order.skeptic` = `{ v, stage, verdict, mult, enforced, mode, reasons[], asOf, evidence{news hits, earnings, move, liquidity}, stages }`. Positions copy it (`position.skeptic`) when the order fills.
- **Log, permanent:** collection `lq_skeptic_verdicts`, one row per order and stage (unique `key` = account|strategy|symbol|signalDate|signalT|stage), vetoes included. Append-only: the schema refuses updates and deletes, like the ledger.
- **Idempotent and safe under the job queue:** a re-run of the same order and stage (a recovered job, the nightly after the morning job) reads back the stored verdict instead of making a new one, so a recovered job gives the same paper result. The log write is inside the same MongoDB transaction as the order change ([JOBS.md](JOBS.md) `atomic()`); if the transaction rolls back, the verdict and the order roll back together and the re-run recomputes. The check only reads (news, bars, calendar) and is a few queries per order, well inside the 50 s unit limit.
- **Client:** Trades → Waiting: each card shows the verdict badge and its reasons (a **preview** as of now for orders that have not reached the open; the real check runs at the open). Trades → Skeptic: the switch, counts and the recent verdict log. Vetoed orders also show in the strategy page order tables with the reason.
- **Read-only report script:** `server/scripts/skeptic-report.ts` (`--pending`, `--position SYMBOL`, or `SYMBOL [asOfISO]`). It cannot write.

## Limits (first pass)

- Keyword rules on headlines are crude on purpose (transparent, no ML). A serious headline that does not use these words is not seen.
- The earnings calendar holds only reports Nasdaq lists for the universe; it can be wrong or late.
- Historical "as of" reports read the news and calendar as stored now: late-stored items published earlier are included, items we never stored are not.
- One shared threshold set for all sleeves. No parameter search; change a threshold only through the review point above.
