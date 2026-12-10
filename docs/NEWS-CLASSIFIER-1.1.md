# News classifier 1.1: holder share sales are not offerings (proposal, Dec 9, 2026)

**Status:** built and tested on branch `news-holder-sales`, NOT live. It changes which buys the news veto blocks, so it waits for Jeremy's go (CLAUDE.md rule 3).

## What is wrong (forward evidence, read-only)
The `offering` keyword rule in `server/src/lquid/core/news.ts` matched any `sells ... shares`. So a holder selling stock it already owns (an executive, a fund, a member of Congress) was read as a company stock offering (dilution), a BAD category, and vetoed buys.

Audit of every `news veto ... offering` order to Dec 9, 2026 (20 orders): **15 rested only on holder-sale headlines**, 4 of those also had another bad category (UNP: legal). Examples:
- SBUX: "Brady Brewer sells 2,229 Starbucks shares at $110.00 ..." (vetoed Dec 8 and Dec 9)
- UNP: "Rep. Harriet M. Hageman Sells Shares of Union Pacific Corporation"
- XEL: "CANADA LIFE ASSURANCE Co Sells 15,526 Shares of Xcel Energy" (the real XEL convertible offering was Nov 3, outside the window)
- EBAY, ORLY, ALAB (Range 4h x2): insider or holder sales
Real offerings in the same audit (kept): KDP $2B stock offering, KKR/BrightView secondary share sale, AMT bond offering.

## Change (1.1)
- Drop `sells? .{0,20}shares` from the offering rule.
- New `insider` rule after the offering rule: `sells/sold/unloads/trims/dumps [count] [up to 3 words] shares`, and EVP/SVP/VP/Rep./senator buy or sell lines. `insider` is not a BAD category, so it never vetoes.
- Explicit offering wording (public/secondary/stock offering, ATM, prices ... offering, share sale, shelf registration, private placement, dilution) still wins because it is checked first.
- Headlines are re-classified at read time (`news.service.ts` `classify`), so stored news is read the new way as soon as it is live. No data is rewritten.

## Reason, goal, exit
- **Reason:** 11 of 20 offering vetoes had no real offering behind them; good setups were blocked by noise.
- **Goal:** the offering veto fires only on real company dilution or debt offerings.
- **Measure:** from go-live, count offering vetoes and check each against its headline (the audit query in this doc's history); expect near-zero holder-sale vetoes.
- **Exit / undo:** a revert commit of the branch merge (`git revert -m 1 <merge>`), then `scripts/lq deploy --fast`. Forward only: no past order is re-run or changed.

## Known leftover (not changed)
- Ticker collision: CSX was vetoed Dec 8 on "Clean Seed Capital Group (CSX) Closes $1.2M Private Placement" (a different company with the same ticker on another exchange). Separate relevance fix, not in 1.1.
