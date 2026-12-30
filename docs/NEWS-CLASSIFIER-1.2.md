# News classifier 1.2: the exact company, and "diluted EPS" is earnings (news_v1@1.2.0)

**Status:** built for Helix ticket LQ-9 on Dec 29, 2026 and accepted Dec 30, 2026. The live API has run it since the evening of Dec 29 (the build worked in the live checkout). Every news read and order snapshot carries `news_v1@1.2.0` from then on, so blocks before and after are easy to tell apart. Follows [NEWS-CLASSIFIER-1.1.md](NEWS-CLASSIFIER-1.1.md) ("Known leftovers").

## What was wrong (LQ-4 audit, Dec 3 to 16, 2026)
- **KO** was blocked 3 times (Dec 11, Dec 14) by a shelf registration from Coca-Cola Consolidated (COKE), a different company. The name check used the first word of the SEC name ("COCA"), so any "Coca-Cola ..." company matched.
- **CSX** picked up "Clean Seed Capital Group Ltd. (CSX) Closes $1.2M Financing" on Dec 8: a different company that uses the CSX ticker on another exchange. A real Jefferies downgrade blocked CSX that day too, so the outcome did not change, but the mix-up could block on its own.
- **WMT** was blocked on Dec 3 by "diluted earnings per share fell": the offering rule's `dilut` keyword read an earnings line as dilution.

## Change (1.2)
All in `server/src/lquid/core/news.ts`; applied at read time, so stored news is read the new way as soon as it is live. No data is rewritten.
- **Look-alike companies:** `LOOKALIKES` lists other companies whose names start like ours (KO: Coca-Cola Consolidated, Europacific, FEMSA, HBC, Hellenic, Bottling, Icecek, Amatil, Beverages). Their names are taken out before the name check, so a headline that names only them is not about our stock. A headline that also names our company still counts.
- **Ticker tags:** a ticker inside a tag ("(CSX)", "NYSE:CSX", "$CSX") is not a name mention. Our ticker in a tag counts for us unless it is on a foreign exchange (TSXV, TSX, CSE, ASX, LSE and others) or it comes right after another company's name with a legal ending ("... Group Ltd. (CSX)"). Bare tags with no company before them ("Why is (SNAP) down?") still count, as before.
- **Ticker-tagged feeds** (Nasdaq, Alpaca) still skip the name check, but a headline plainly about a look-alike company or our ticker on another listing, without naming us too, is dropped (`otherCompany`).
- **"Diluted EPS":** the offering rule's `dilut...` no longer matches earnings wording: "diluted earnings / EPS / net income / loss / profit / share(s) / per share" and "per diluted share". Those lines fall through to earnings. "Dilution", "dilutive offering", "dilution fears" and every explicit offering phrase still read as offerings.

## Reason, goal, measure, exit
- **Reason:** buys were blocked by news about other companies and by earnings wording.
- **Goal:** the news check only counts headlines about the stock itself, and the offering block fires only on real offerings.
- **Measure:** from go-live, check each news block's headlines (the bad headlines are stored on the order); expect no other-company or "diluted EPS" blocks.
- **Exit / undo:** revert the LQ-9 commits and redeploy. Forward only: no past order is re-run or changed.

## Left out on purpose
- Past blocked orders are not re-scored or changed.
- Downgrade handling is unchanged.
- The skeptic pre-trade check (shadow) keeps its own offering words unchanged while its two-week review (LQ-8) runs.
- Only KO has a look-alike list today; other symbols are added the same way, with a reason, when the audits find one.
