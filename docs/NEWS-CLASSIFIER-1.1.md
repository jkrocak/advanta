# News classifier 1.1: holder share sales are not offerings (news_v1@1.1.0)

**Status:** proposed Dec 9, 2026 on branch `news-holder-sales`; approved and brought in by Helix ticket LQ-4 (Dec 17, 2026). Live from the day LQ-4 is accepted and deployed. The news rules version on every news read and order snapshot is `news_v1@1.1.0` from then on, so blocks before and after are easy to tell apart.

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
- LQ-4 (Dec 17): the existing insider rule "sale ... by ... officer/director/..." now allows up to 50 characters between "by" and the title (was 25), so "A 340,086-share sale by a Hewlett Packard Enterprise (HPE) officer" is an insider line, not a "share sale" offering.
- Explicit offering wording (public/secondary/stock offering, ATM, prices ... offering, share sale, shelf registration, private placement, dilution) still wins because it is checked first.
- Headlines are re-classified at read time (`news.service.ts` `classify`), so stored news is read the new way as soon as it is live. No data is rewritten.

## Reason, goal, exit
- **Reason:** 11 of 20 offering vetoes had no real offering behind them; good setups were blocked by noise.
- **Goal:** the offering veto fires only on real company dilution or debt offerings.
- **Measure:** from go-live, count offering vetoes and check each against its headline (the audit query in this doc's history); expect near-zero holder-sale vetoes.
- **Exit / undo:** a revert commit of the branch merge (`git revert -m 1 <merge>`), then `scripts/lq deploy --fast`. Forward only: no past order is re-run or changed.

## Look-back count (LQ-4, Dec 17, 2026; read only, no order re-run or changed)
Every order blocked by the news check with an offering headline, Dec 3 to Dec 16, 2026, re-read with the 1.1 rules from the bad headlines stored on the order:
- **71** offering blocks (of 189 news blocks in all).
- **45 would not have been blocked** by the news check: every bad headline was a holder sale (examples: SBUX, XEL, EBAY, ORLY, ALAB Range 4h x2, SNOW, CB, ALL, GILD, HLT, ICE, MDLZ, BLK, HPE). Other checks (caps, skeptic) could still have stopped some of them; this counts the news check only.
- **19 stay blocked by other bad news** in the same window (legal or downgrade: UNP, AAPL, DELL, WM, CME, SBUX Dec 10, ALL Dec 15, CSX Dec 8).
- **7 stay blocked as offerings:** 3 real (AMT bond offering, KKR/BrightView secondary sale, KDP $2B stock offering); 3 on KO from a shelf registration by Coca-Cola Consolidated (COKE), a different company; 1 on WMT from "diluted earnings per share fell" (the `dilut` keyword, an earnings line, not an offering).
- Approximation: when other bad news remains, the absorption test is not recomputed; it can only stay a block or turn into "absorbed", never a new block.

## Known leftovers (not changed by 1.1; all three fixed in [1.2](NEWS-CLASSIFIER-1.2.md), LQ-9)
- **CSX (checked in LQ-4):** blocked Dec 8 with two bad headlines: "Clean Seed Capital Group Ltd. (CSX) Closes $1.2M Financing" (a different company that uses the CSX ticker on another exchange) and a real Jefferies downgrade of CSX. The downgrade alone would have blocked it, so the mix-up did not change that day's outcome. Under 1.1 the Clean Seed line reads as "other". The mix-up itself (another company's headline tagged with our ticker) is a relevance problem; a fix is a separate ticket.
- **KO / COKE:** the same kind of mix-up by company name ("Coca-Cola" matches both). It held 3 KO blocks (Dec 11 and Dec 14). Separate ticket.
- **"diluted EPS":** the `dilut` keyword also matches earnings lines ("diluted earnings per share fell"). 1 block (WMT, Dec 3). Separate ticket.
