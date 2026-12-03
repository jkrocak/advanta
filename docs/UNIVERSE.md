# LQUID universe v1 (locked)

Version `universe_v1`, built 2026-12-02, effective for new names from the 2026-12-03 session. **250 stocks = 85 original + 165 added.**

Code: `server/src/lquid/universe.ts` (the list), `lquid.config.ts` (`UNIVERSE`, `eligibleFrom`). Machine-readable copy with screen results: [universe-v1.json](universe-v1.json). Changing the list means a new version with its own date; it is never tuned on performance.

## Sources (real lists, not memory)
- **S&P 500 constituents** (503 rows): Wikipedia, "List of S&P 500 companies", revision 1384572480 (2026-11-08T23:01:02Z), table id=constituents
- **Nasdaq-100 constituents** (101 rows): api.nasdaq.com/api/quote/list-type/nasdaq100, as of Dec 2, 2026
- Prices/volume for the screen: Yahoo chart API daily bars (the same provider and data guard as the nightly job), as of the 2026-12-02 close.

## Screen rules (applied once, 516 candidates fetched)
1. Candidates = union of S&P 500 and Nasdaq-100 constituents (518 symbols)
1. Keep all 85 original names (incl. ALAB) unconditionally
1. Skip tickers containing "." (share-class tickers map differently across data sources: BRK.B, BF.B)
1. One share class per company: of GOOG/GOOGL, FOX/FOXA, NWS/NWSA keep the original member, else the higher 50-day dollar volume
1. Price: last close >= $10
1. Liquidity: 50-day average dollar volume (close x volume) >= $50M
1. History: >= 252 daily bars (about 1 year) from Yahoo chart, so RSI(2), 200-day average and weekly cipher checks have data; monthly cipher checks show n/a when < 40 months, as before
1. Data guard: no close-to-close move over 3x or under 1/3 in the last ~300 bars (same guard as the nightly job); last bar must be the 2026-12-02 session
1. Size cap: of the names passing, take the top 165 by 50-day dollar volume (liquidity only; no performance data used) to reach 250 total

Result: 436 names passed; the top 165 by 50-day dollar volume were added (cutoff ≈ $446M a day). Rejected: price 1, adv 2, bars 4, guard 0, lastdate 1, dupclass 3.
Rejected for history (<252 bars, new listings): FDXF, HONA, SPCX, VYLR; stale last bar: AES; price < $10: SKYD; $ volume < $50M: ERIE, NWS; duplicate share class: GOOG, NWS, FOX.

Original 85 names (kept unconditionally; 15 of them are not in either index list: BABA, CHWY, CRDO, DOCU, ETSY, LCID, NET, PTON, RIVN, SNAP, SNOW, TDOC, TSM, U, ZM — all still pass the price/liquidity/history screen):

ALAB, AAPL, ADBE, AMAT, AMD, AMZN, ANET, APP, ASML, AVGO, AXON, BA, BABA, BIIB, CAT, CHWY, COST, CRDO, CRM, CRWD, CSCO, CVS, DDOG, DIS, DOCU, EL, ETN, ETSY, F, GE, GILD, GOOGL, HOOD, IBM, INTC, INTU, ISRG, JPM, KHC, KLAC, LCID, LLY, LRCX, LULU, MA, META, MMM, MO, MRNA, MRVL, MSFT, MU, NET, NFLX, NKE, NOW, NVDA, ORCL, PANW, PFE, PLTR, PTON, PYPL, QCOM, RIVN, SBUX, SHOP, SMCI, SNAP, SNOW, T, TDOC, TGT, TSLA, TSM, TWLO, TXN, U, UBER, V, VRT, VZ, XOM, XYZ, ZM

## Added names (165, ranked by 50-day dollar volume)

| # | Symbol | Company | Lists | Close | $M/day (50d) |
|---|---|---|---|---|---|
| 1 | SNDK | Sandisk | sp500 + ndx | 90.07 | 13261 |
| 2 | LITE | Lumentum | sp500 + ndx | 587.32 | 4144 |
| 3 | NBIS | Nebius Group N.V. Class A Ordinary Shares | ndx | 102.32 | 3875 |
| 4 | BE | Bloom Energy | sp500 | 225.79 | 3686 |
| 5 | CRWV | CoreWeave, Inc. Class A Common Stock | ndx | 52.11 | 3460 |
| 6 | DELL | Dell Technologies | sp500 | 357.15 | 3415 |
| 7 | STX | Seagate Technology | sp500 + ndx | 577.38 | 3406 |
| 8 | WDC | Western Digital | sp500 + ndx | 323.2 | 3058 |
| 9 | GEV | GE Vernova | sp500 | 819.28 | 2872 |
| 10 | WMT | Walmart | sp500 + ndx | 126.64 | 2782 |
| 11 | MSTR | Strategy Inc Common Stock Class A | ndx | 83.97 | 2551 |
| 12 | UNH | UnitedHealth Group | sp500 | 359.25 | 2438 |
| 13 | JNJ | Johnson & Johnson | sp500 | 267.53 | 2107 |
| 14 | COHR | Coherent Corp. | sp500 | 260.64 | 2081 |
| 15 | GS | Goldman Sachs | sp500 | 846.95 | 2065 |
| 16 | BAC | Bank of America | sp500 | 48.5 | 1968 |
| 17 | ADI | Analog Devices | sp500 + ndx | 351.77 | 1787 |
| 18 | MDT | Medtronic | sp500 | 94.56 | 1742 |
| 19 | CVX | Chevron Corporation | sp500 | 215.67 | 1732 |
| 20 | KO | Coca-Cola Company (The) | sp500 | 94.58 | 1713 |
| 21 | HD | Home Depot (The) | sp500 | 356.33 | 1677 |
| 22 | PG | Procter & Gamble | sp500 | 174.32 | 1535 |
| 23 | ABBV | AbbVie | sp500 | 286.2 | 1520 |
| 24 | MCD | McDonald's | sp500 | 278.6 | 1470 |
| 25 | MRK | Merck & Co. | sp500 | 142.72 | 1463 |
| 26 | TMO | Thermo Fisher Scientific | sp500 | 702.5 | 1459 |
| 27 | ACN | Accenture | sp500 | 235.43 | 1418 |
| 28 | PEP | PepsiCo | sp500 + ndx | 141.37 | 1297 |
| 29 | ARM | Arm Holdings plc American Depositary Shares | ndx | 173.82 | 1270 |
| 30 | COIN | Coinbase | sp500 | 108.1 | 1262 |
| 31 | AMGN | Amgen | sp500 + ndx | 482.4 | 1248 |
| 32 | C | Citigroup | sp500 | 119.17 | 1217 |
| 33 | MPWR | Monolithic Power Systems | sp500 + ndx | 1371.6 | 1178 |
| 34 | MS | Morgan Stanley | sp500 | 174.79 | 1167 |
| 35 | GLW | Corning Inc. | sp500 | 115.73 | 1163 |
| 36 | RKLB | Rocket Lab Corporation Common Stock | ndx | 58.56 | 1161 |
| 37 | BKNG | Booking Holdings | sp500 + ndx | 151.4 | 1160 |
| 38 | NXPI | NXP Semiconductors | sp500 + ndx | 263.51 | 1143 |
| 39 | VLO | Valero Energy | sp500 | 356.72 | 1136 |
| 40 | WFC | Wells Fargo | sp500 | 81.86 | 1135 |
| 41 | APH | Amphenol | sp500 | 81.86 | 1118 |
| 42 | LIN | Linde plc | sp500 + ndx | 523.16 | 1091 |
| 43 | MELI | MercadoLibre, Inc. Common Stock | ndx | 1524.04 | 1052 |
| 44 | HPE | Hewlett Packard Enterprise | sp500 | 46.13 | 1050 |
| 45 | CEG | Constellation Energy | sp500 + ndx | 261.14 | 1045 |
| 46 | TJX | TJX Companies | sp500 | 136.62 | 1039 |
| 47 | NEE | NextEra Energy | sp500 | 87.47 | 1027 |
| 48 | TER | Teradyne | sp500 + ndx | 241 | 1025 |
| 49 | PM | Philip Morris International | sp500 | 185.55 | 1013 |
| 50 | SNPS | Synopsys | sp500 + ndx | 427.35 | 980 |
| 51 | CIEN | Ciena | sp500 | 291.34 | 978 |
| 52 | AXP | American Express | sp500 | 320.43 | 948 |
| 53 | MPC | Marathon Petroleum | sp500 | 378.74 | 948 |
| 54 | TMUS | T-Mobile US | sp500 + ndx | 173.62 | 946 |
| 55 | RTX | RTX Corporation | sp500 | 203.76 | 935 |
| 56 | VST | Vistra Corp. | sp500 | 134.14 | 927 |
| 57 | MCHP | Microchip Technology | sp500 + ndx | 61.83 | 922 |
| 58 | ABT | Abbott Laboratories | sp500 | 106.08 | 912 |
| 59 | DHR | Danaher Corporation | sp500 | 228.68 | 906 |
| 60 | COP | ConocoPhillips | sp500 | 140.68 | 905 |
| 61 | DASH | DoorDash | sp500 + ndx | 175.69 | 898 |
| 62 | PWR | Quanta Services | sp500 | 679.75 | 854 |
| 63 | SYK | Stryker Corporation | sp500 | 315.97 | 852 |
| 64 | OKTA | Okta, Inc. | sp500 | 210.34 | 851 |
| 65 | SCHW | Charles Schwab Corporation | sp500 | 92.36 | 842 |
| 66 | COF | Capital One | sp500 | 182.88 | 837 |
| 67 | DE | Deere & Company | sp500 | 645.51 | 832 |
| 68 | FCX | Freeport-McMoRan | sp500 | 53.09 | 824 |
| 69 | ABNB | Airbnb | sp500 + ndx | 184.32 | 815 |
| 70 | PSX | Phillips 66 | sp500 | 252.79 | 796 |
| 71 | TTWO | Take-Two Interactive | sp500 + ndx | 240.29 | 795 |
| 72 | UNP | Union Pacific Corporation | sp500 | 303.54 | 791 |
| 73 | LMT | Lockheed Martin | sp500 | 606.65 | 783 |
| 74 | ON | ON Semiconductor | sp500 | 69.76 | 779 |
| 75 | VRTX | Vertex Pharmaceuticals | sp500 + ndx | 539.87 | 759 |
| 76 | REGN | Regeneron Pharmaceuticals | sp500 + ndx | 998.61 | 758 |
| 77 | BSX | Boston Scientific | sp500 | 44.09 | 755 |
| 78 | SPGI | S&P Global | sp500 | 468 | 755 |
| 79 | HWM | Howmet Aerospace | sp500 | 227.93 | 753 |
| 80 | CDNS | Cadence Design Systems | sp500 + ndx | 307.1 | 746 |
| 81 | FTNT | Fortinet | sp500 + ndx | 147.84 | 741 |
| 82 | NEM | Newmont | sp500 | 108.26 | 740 |
| 83 | FIX | Comfort Systems USA | sp500 | 1243.49 | 736 |
| 84 | BLK | BlackRock | sp500 | 1167.61 | 735 |
| 85 | BMY | Bristol Myers Squibb | sp500 | 63.08 | 731 |
| 86 | MCK | McKesson | sp500 | 1055.26 | 711 |
| 87 | LOW | Lowe's | sp500 | 236.47 | 703 |
| 88 | CMCSA | Comcast | sp500 + ndx | 25.29 | 698 |
| 89 | WELL | Welltower | sp500 | 245.24 | 692 |
| 90 | CMI | Cummins | sp500 | 449.22 | 689 |
| 91 | HUM | Humana | sp500 | 432.21 | 688 |
| 92 | RCL | Royal Caribbean Group | sp500 | 330.65 | 675 |
| 93 | RDDT | Reddit | sp500 | 97.18 | 662 |
| 94 | SHW | Sherwin-Williams | sp500 | 358.43 | 661 |
| 95 | EQIX | Equinix | sp500 | 1010.13 | 658 |
| 96 | FICO | Fair Isaac | sp500 | 684.55 | 657 |
| 97 | SO | Southern Company | sp500 | 95.89 | 650 |
| 98 | TT | Trane Technologies | sp500 | 428.31 | 647 |
| 99 | AZO | AutoZone | sp500 | 3175.13 | 640 |
| 100 | ADP | Automatic Data Processing | sp500 + ndx | 317.16 | 637 |
| 101 | CVNA | Carvana | sp500 | 72.65 | 630 |
| 102 | JCI | Johnson Controls | sp500 | 143.73 | 629 |
| 103 | CMG | Chipotle Mexican Grill | sp500 | 38.01 | 629 |
| 104 | KMB | Kimberly-Clark | sp500 | 109.27 | 624 |
| 105 | AKAM | Akamai Technologies | sp500 | 94.97 | 622 |
| 106 | BX | Blackstone Inc. | sp500 | 122.49 | 616 |
| 107 | HLT | Hilton Worldwide | sp500 | 373.59 | 614 |
| 108 | GM | General Motors | sp500 | 81.86 | 612 |
| 109 | KDP | Keurig Dr Pepper | sp500 + ndx | 35.12 | 611 |
| 110 | PH | Parker Hannifin | sp500 | 955.17 | 609 |
| 111 | HCA | HCA Healthcare | sp500 | 456.92 | 605 |
| 112 | URI | United Rentals | sp500 | 1125.6 | 602 |
| 113 | PGR | Progressive Corporation | sp500 | 229.37 | 597 |
| 114 | MAR | Marriott International | sp500 + ndx | 427.16 | 594 |
| 115 | CME | CME Group | sp500 | 323.63 | 587 |
| 116 | ELV | Elevance Health | sp500 | 384.12 | 587 |
| 117 | SLB | Schlumberger | sp500 | 49.91 | 583 |
| 118 | ILMN | Illumina, Inc. | sp500 | 215.53 | 578 |
| 119 | HON | Honeywell Technologies | sp500 + ndx | 236.28 | 575 |
| 120 | CB | Chubb Limited | sp500 | 376.83 | 571 |
| 121 | OXY | Occidental Petroleum | sp500 | 56.08 | 567 |
| 122 | XEL | Xcel Energy | sp500 + ndx | 82.02 | 566 |
| 123 | WMB | Williams Companies | sp500 | 72.29 | 560 |
| 124 | UPS | United Parcel Service | sp500 | 117.76 | 556 |
| 125 | CCL | Carnival Corporation | sp500 | 29.2 | 554 |
| 126 | DUK | Duke Energy | sp500 | 131.31 | 554 |
| 127 | AMT | American Tower | sp500 | 182.89 | 553 |
| 128 | PDD | PDD Holdings Inc. American Depositary Shares | ndx | 86.88 | 550 |
| 129 | TRV | Travelers Companies (The) | sp500 | 408.04 | 549 |
| 130 | CSX | CSX Corporation | sp500 + ndx | 52.58 | 541 |
| 131 | ORLY | O'Reilly Automotive | sp500 + ndx | 93.08 | 541 |
| 132 | UAL | United Airlines Holdings | sp500 | 106.99 | 534 |
| 133 | DAL | Delta Air Lines | sp500 | 82.71 | 534 |
| 134 | PTC | PTC Inc. | sp500 | 196.88 | 524 |
| 135 | CI | Cigna | sp500 | 269.59 | 524 |
| 136 | MSI | Motorola Solutions | sp500 | 560.12 | 521 |
| 137 | ROST | Ross Stores | sp500 + ndx | 207.62 | 521 |
| 138 | MDLZ | Mondelez International | sp500 + ndx | 66.96 | 517 |
| 139 | WM | Waste Management | sp500 | 244.45 | 514 |
| 140 | DVN | Devon Energy | sp500 | 44.76 | 512 |
| 141 | ICE | Intercontinental Exchange | sp500 | 179.86 | 508 |
| 142 | BNY | BNY Mellon | sp500 | 150.37 | 503 |
| 143 | PLD | Prologis | sp500 | 127.99 | 502 |
| 144 | EXPE | Expedia Group | sp500 | 254.43 | 502 |
| 145 | FSLR | First Solar | sp500 | 151.82 | 496 |
| 146 | NOC | Northrop Grumman | sp500 | 565.61 | 495 |
| 147 | EOG | EOG Resources | sp500 | 153.42 | 491 |
| 148 | P | Everpure | sp500 | 111.62 | 486 |
| 149 | KKR | KKR & Co. | sp500 | 96.16 | 485 |
| 150 | CRH | CRH plc | sp500 | 93.86 | 485 |
| 151 | EBAY | eBay Inc. | sp500 | 109.05 | 485 |
| 152 | CL | Colgate-Palmolive | sp500 | 98.58 | 483 |
| 153 | ADSK | Autodesk | sp500 + ndx | 246.87 | 478 |
| 154 | MRSH | Marsh McLennan | sp500 | 214.41 | 476 |
| 155 | KEYS | Keysight Technologies | sp500 | 298.87 | 470 |
| 156 | ALL | Allstate | sp500 | 265.93 | 465 |
| 157 | AEP | American Electric Power | sp500 + ndx | 130.29 | 465 |
| 158 | CAH | Cardinal Health | sp500 | 268.85 | 465 |
| 159 | EMR | Emerson Electric | sp500 | 167.8 | 464 |
| 160 | FLEX | Flex Ltd. | sp500 | 79.05 | 463 |
| 161 | MNST | Monster Beverage | sp500 + ndx | 43.67 | 460 |
| 162 | AON | Aon plc | sp500 | 340.03 | 456 |
| 163 | NTAP | NetApp | sp500 | 167.55 | 451 |
| 164 | MLM | Martin Marietta Materials | sp500 | 541.6 | 449 |
| 165 | SWKS | Skyworks Solutions | sp500 | 77.3 | 446 |

## Operating notes
- Existing paper accounts continue unchanged. New names are evaluated only for sessions from the effective date on (`eligibleFrom`); the stock page shows their rules before that, but no signal or order can come from an earlier session. Same shared risk rails.
- Nightly data: Yahoo daily bars for all names, one at a time, 400 ms apart; HTTP 429 is retried after 15 s and 45 s; 8 failures in a row stop the run's refresh and the rest are listed as failed (stored bars kept, never filled). Failures are shown on the Overview.
- News: the daily run pulls Nasdaq + SEC feeds for every name; Google News history is backfilled slowly (3 stocks per 10-minute tick) for names without any.
- Earnings: the Nasdaq earnings calendar is fetched by date, so new names are covered automatically.
