<template>
  <div ref="root" class="lf" :class="{ portrait, idleUi }" @mousemove="poke" @touchstart.passive="poke" @click="closeEx(); navOpen = false; sndOpen = false">
    <canvas ref="cv" class="lf-canvas" aria-hidden="true" />
    <!-- clear water with a faint tint (cards' news water) -->
    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      <linearGradient id="lqw-bull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(190,250,215)" stop-opacity=".26" /><stop offset=".6" stop-color="rgb(62,214,122)" stop-opacity=".30" /><stop offset="1" stop-color="rgb(150,245,190)" stop-opacity=".55" /></linearGradient>
      <linearGradient id="lqw-bear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(255,215,222)" stop-opacity=".24" /><stop offset=".6" stop-color="rgb(217,112,126)" stop-opacity=".30" /><stop offset="1" stop-color="rgb(255,180,190)" stop-opacity=".52" /></linearGradient>
    </defs></svg>

    <header class="lf-top">
      <div class="lf-navw" @click.stop>
        <button class="lf-brand" title="Menu" @click="navOpen = !navOpen"><LquidMark class="h-6 w-6" /><span>lquid</span><svg viewBox="0 0 12 12" class="lf-caret"><path d="M3 4.5l3 3 3-3" /></svg></button>
        <nav v-if="navOpen" class="lf-nav">
          <button @click="openDash(); navOpen = false">Portfolio details</button>
          <RouterLink v-for="n in navLinks" :key="n.to" :to="n.to">{{ n.label }}</RouterLink>
        </nav>
      </div>
      <span class="lf-live lf-hudchip"><i />Live</span>
      <span v-if="mood" class="lf-mood" :title="`S&P 500 ${mood.up ? 'above' : 'below'} its 200-day average`">
        <svg viewBox="0 0 12 12" :class="mood.up ? 'up' : 'down'"><path :d="mood.up ? 'M6 2l4 6H2z' : 'M6 10L2 4h8z'" /></svg>S&amp;P 500
      </span>
      <span v-if="preview" class="lf-tag">{{ portrait ? 'Preview' : 'Preview motion · real data' }}</span>
      <div v-if="pf?.ready" class="lf-hk ml-auto" data-testid="header-kpis" @click.stop="openDash">
        <span class="tabular-nums"><b>{{ usd0(pf.equity) }}</b></span>
        <span v-if="pf.today" class="tabular-nums" :class="tone(pf.today.change)">{{ signedUsd(pf.today.change) }} <small>({{ pct(pf.today.changePct, 2, true) }})</small></span>
        <span v-if="!portrait" class="muted">today</span>
      </div>
      <span class="lf-clock tabular-nums" :class="{ 'ml-auto': !pf?.ready }">{{ clock }}</span>
      <span class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">PAPER</span>
      <button v-if="!snd.chosen" class="lf-enable" @click.stop="soundSet(true)">Enable sound</button>
      <div class="lf-sndw" @click.stop>
        <button class="lf-fs" :class="{ on: snd.on }" :title="snd.on ? 'Sound on' : 'Sound off'" @click="sndOpen = !sndOpen">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8v4h3l4 3V5L6 8H3z" /><path v-if="snd.on" d="M13 7.5a3.5 3.5 0 010 5M15.2 5.5a6.5 6.5 0 010 9" /><path v-else d="M13.5 8l4 4M17.5 8l-4 4" /></svg>
        </button>
        <div v-if="sndOpen" class="lf-snd">
          <label class="flex items-center gap-2"><input type="checkbox" :checked="snd.on" @change="soundSet(($event.target as HTMLInputElement).checked)" /> Sound</label>
          <label class="flex items-center gap-2 text-xs muted">Volume <input type="range" min="0" max="1" step="0.05" :value="snd.vol" :disabled="!snd.on" @input="soundVol(+($event.target as HTMLInputElement).value)" /></label>
          <div class="lbl mt-1">Test (demo only, not real)</div>
          <div class="flex flex-wrap gap-1.5">
            <button v-for="t in tests" :key="t.id" class="lf-tb" @click="runTest(t.id)">{{ t.label }}</button>
          </div>
        </div>
      </div>
      <button class="lf-fs" :title="fs ? 'Exit full screen' : 'Full screen'" @click.stop="toggleFs">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path v-if="!fs" d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /><path v-else d="M7 3v4H3M17 7h-4V3M13 17v-4h4M3 13h4v4" /></svg>
      </button>
    </header>

    <!-- hub mark (crisp DOM over the canvas pool) and strategy labels -->
    <!-- the hub is drawn as water on the canvas (no logo/backdrop over the pool) -->
    <div v-for="(n, i) in nodes" :key="n.id" class="lf-node" :class="{ lit: n.likely > 0, hit: nodeHit.has(n.id) }" :style="labelStyle(i)">
      <span class="cnt l" :class="{ on: n.likely }" title="Potential buys">{{ n.likely || '·' }}</span><span class="nm">{{ n.short }}</span><span class="cnt r" :class="{ on: n.open }" title="Open trades">{{ n.open || '·' }}</span>
    </div>

    <!-- portfolio KPIs left of the drop (tap for the full portfolio details) -->
    <section v-if="!portrait && pf?.ready" class="lf-kpi" :style="sideStyle('left')" data-testid="kpis" @click.stop="openDash">
      <div class="lbl">Portfolio</div>
      <div class="lf-kv tabular-nums">{{ usd0(pf.equity) }}</div>
      <div class="lf-kgrid">
        <div><span>Today</span><b class="tabular-nums" :class="tone(pf.today?.change)">{{ signedUsd(pf.today?.change) }}</b></div>
        <div><span>Open P&amp;L</span><b class="tabular-nums" :class="tone(openPnl)">{{ signedUsd(openPnl) }}</b></div>
        <div><span>Realized</span><b class="tabular-nums" :class="tone(realized)">{{ signedUsd(realized) }}</b></div>
        <div><span>Since start</span><b class="tabular-nums" :class="tone(pf.returnPct)">{{ pct(pf.returnPct, 2, true) }}</b></div>
        <div><span>Invested</span><b class="tabular-nums">{{ usd0(pf.invested) }}</b></div>
        <div><span>Cash</span><b class="tabular-nums">{{ usd0(pf.cash) }}</b></div>
      </div>
      <div class="lf-bench">
        <span v-for="b in pf.benchmarks || []" :key="b.symbol">{{ b.symbol === 'SPY' ? 'S&P 500' : 'Nasdaq-100' }} <b :class="tone(b.returnPct)">{{ pct(b.returnPct, 2, true) }}</b></span>
      </div>
      <p class="lf-status"><i :class="attention ? 'warn' : ''" />{{ attention || statusText }}</p>
    </section>
    <section v-if="!portrait && sec?.sectors?.length" class="lf-sec" :style="sideStyle('right')" data-testid="sectors" @click.stop>
      <div class="lbl flex"><span>Sectors · today</span><span class="ml-auto">1 wk</span></div>
      <div v-for="x in sec.sectors" :key="x.sector" class="lf-srow" :title="`${x.sector}: ${x.n} of our stocks · today ${pct(x.day, 2, true)} · 1 week ${pct(x.week, 2, true)} (as of ${sec.asOf})`">
        <span class="lf-sname">{{ secShort(x.sector) }}</span>
        <span class="lf-sbar"><i :class="x.day >= 0 ? 'up' : 'down'" :style="barStyle(x.day, secMax.day)" /></span>
        <span class="tabular-nums lf-sval" :class="tone(x.day)">{{ pct(x.day, 1, true) }}</span>
        <span class="lf-sbar wk"><i :class="x.week >= 0 ? 'up' : 'down'" :style="barStyle(x.week, secMax.week)" /></span>
      </div>
    </section>

    <!-- news flows top-down through the center -->
    <div v-if="!portrait" class="lf-feed" aria-live="off">
      <div v-for="f in feed" :key="f.id" :ref="(el) => feedRef(f.id, el)" class="lf-fi" :class="[f.kind, f.label, { hang: f.state === 'hang' }]" :style="{ left: feedX + 'px', width: feedW + 'px' }" @click.stop="openEx({ kind: 'news', symbol: f.symbol, side: 'center', headline: f.headline }, $event)">
        <svg v-if="f.label === 'bullish' || f.label === 'bearish'" viewBox="0 0 12 12" class="lf-dir" :class="f.label" :aria-label="f.label"><path :d="f.label === 'bullish' ? 'M6 1.5l4.5 6.5h-9z' : 'M6 10.5L1.5 4h9z'" /></svg>
        <div class="min-w-0">
          <div v-if="f.symbol !== 'MARKET'" class="lf-fh"><b>{{ f.symbol }}</b><span v-if="names[f.symbol]"> · {{ names[f.symbol] }}</span><i v-if="sectorOf(f.symbol)" class="lf-sx" :class="secTone(f.symbol)">{{ secShort(sectorOf(f.symbol)) }}</i></div>
          <span>{{ f.headline }}</span>
        </div>
      </div>
    </div>

    <!-- LEFT: potential buys -->
    <section class="lf-lane" :style="laneStyle('wait')" data-testid="live-waiting" @mouseenter="hold.wait = true" @mouseleave="hold.wait = false" @touchstart.passive="touchHold('wait')">
      <h2>Potential buys <span class="muted">{{ waitCards.length || '' }}</span></h2>
      <Transition name="pg" mode="out-in">
        <div :key="wPage.page" class="lf-cards">
          <article v-for="w in wPage.shown" :key="w.key" :data-key="w.key" :data-keys="w.keys.join(' ')" class="lf-wc" :class="[w.kind, { hit: anyIn(hits, w.keys), incoming: anyIn(incoming, w.keys), pinned: isPinnedW(w), sel: ex?.symbol === w.symbol, joined: ex?.symbol === w.symbol && !!exJoin && !ex.cardGone, ['join-' + ex?.side]: ex?.symbol === w.symbol, hasdrop: !!news[w.symbol] }]" @click.stop="openEx({ kind: 'stock', symbol: w.symbol, side: 'left' }, $event)">
            <svg viewBox="0 0 32 32" class="lf-ring" :title="`${w.met} of ${w.of} conditions`">
              <circle cx="16" cy="16" r="13" class="bg" />
              <circle cx="16" cy="16" r="13" class="fg" :stroke-dasharray="81.7" :stroke-dashoffset="81.7 * (1 - (w.of ? w.met / w.of : 1))" />
              <circle cx="16" cy="16" r="4" :fill="sleeveColor(w.strategyId)" />
            </svg>
            <div class="lf-wc-id">
              <div><b>{{ w.symbol }}</b><span class="lf-tf">{{ tfLabel(w.tf) }}</span><span v-if="w.strats.length > 1" class="lf-sd" :title="w.strats.map((x) => x.short).join(' · ')"><i v-for="x in w.strats" :key="x.id" :style="{ background: sleeveColor(x.id) }" /></span><i v-if="sectorOf(w.symbol)" class="lf-sx" :class="secTone(w.symbol)">{{ secShort(sectorOf(w.symbol)) }}</i><svg v-if="w.kind !== 'likely'" viewBox="0 0 16 16" class="lf-ok"><path d="M3.5 8.5l3 3 6-7" /></svg></div>
              <span class="muted lf-name">{{ names[w.symbol] || stratLabel(w) }}<template v-if="names[w.symbol]"> · {{ stratLabel(w) }}</template></span>
            </div>
            <svg v-if="!portrait" viewBox="0 0 100 28" preserveAspectRatio="none" class="lf-wc-spark">
              <line v-if="w.firstPrice && w.spark.length > 1" x1="0" x2="100" :y1="yOf(w.spark, w.firstPrice)" :y2="yOf(w.spark, w.firstPrice)" class="lvl" />
              <path :d="sparkD(w.spark, 100, 28)" />
            </svg>
            <span v-if="w.price" class="lf-px tabular-nums">{{ w.price.toFixed(2) }}</span>
            <NewsDrop v-if="news[w.symbol]" :d="news[w.symbol]" :arriving="arriving.has(w.symbol)" @open="openEx({ kind: 'stock', symbol: w.symbol, side: 'left' }, $event)" />
          </article>
        </div>
      </Transition>
      <div v-if="wPage.pages > 1" class="lf-dots"><button v-for="k in wPage.pages" :key="k" :class="{ on: k - 1 === wPage.page }" :title="`Page ${k}`" @click.stop="jump('wait', k - 1)" /></div>
    </section>

    <!-- RIGHT: trades we are in -->
    <section class="lf-lane" :style="laneStyle('trades')" data-testid="live-trades" @mouseenter="hold.trades = true" @mouseleave="hold.trades = false" @touchstart.passive="touchHold('trades')">
      <h2>In trades <span class="muted">{{ tradeCards.length || '' }}</span></h2>
      <Transition name="pg" mode="out-in">
        <div :key="tPage.page" class="lf-cards">
          <article v-for="t in tPage.shown" :key="t.key" :data-key="t.key" :data-keys="t.keys.join(' ')" class="lf-tc" :class="[t.pnlPct > 0 ? 'up' : t.pnlPct < 0 ? 'down' : '', { incoming: anyIn(incoming, t.keys), sel: ex?.symbol === t.symbol, joined: ex?.symbol === t.symbol && !!exJoin && !ex.cardGone, ['join-' + ex?.side]: ex?.symbol === t.symbol, hasdrop: !!news[t.symbol] }]" @click.stop="openEx({ kind: 'stock', symbol: t.symbol, side: 'right' }, $event)">
            <div class="flex items-baseline gap-2"><b>{{ t.symbol }}</b><span v-if="t.strats.length > 1" class="lf-sd" :title="t.strats.map((x) => x.short).join(' · ')"><i v-for="x in t.strats" :key="x.id" :style="{ background: sleeveColor(x.id) }" /></span><i v-if="sectorOf(t.symbol)" class="lf-sx" :class="secTone(t.symbol)">{{ secShort(sectorOf(t.symbol)) }}</i><span class="muted text-xs lf-name">{{ names[t.symbol] ? names[t.symbol] + ' · ' : '' }}{{ stratLabel(t) }}</span><span class="tabular-nums text-xs">{{ t.price.toFixed(2) }}</span><span class="ml-auto tabular-nums" :class="t.pnlPct > 0 ? 'up' : t.pnlPct < 0 ? 'down' : 'muted'">{{ pct(t.pnlPct, 1, true) }}</span></div>
            <svg viewBox="0 0 120 24" preserveAspectRatio="none" class="lf-spark"><path :d="sparkD([...(sparks[t.symbol] || []), t.price], 120, 24)" /></svg>
            <div v-if="t.stop != null" class="lf-hp" title="stop → target"><i :style="{ width: `${hp(t) * 100}%` }" /></div>
            <NewsDrop v-if="news[t.symbol]" :d="news[t.symbol]" :arriving="arriving.has(t.symbol)" @open="openEx({ kind: 'stock', symbol: t.symbol, side: 'right' }, $event)" />
          </article>
          <div v-for="k in emptySlots" :key="'slot' + k" :data-slot="k" class="lf-slot" :class="{ glow: slotGlow && k === 1 }" />
        </div>
      </Transition>
      <div v-if="tPage.pages > 1" class="lf-dots"><button v-for="k in tPage.pages" :key="k" :class="{ on: k - 1 === tPage.page }" :title="`Page ${k}`" @click.stop="jump('trades', k - 1)" /></div>
    </section>

    <!-- narration + invested vs cash -->
    <footer class="lf-foot" :style="footStyle">
      <div class="lf-bar" :title="`in trades ${pct(investedPct, 0)} · cap ${pct(capPct, 0)}`">
        <i class="inv" :style="{ width: `${investedPct * 100}%` }" />
        <i class="res" :style="{ left: `${investedPct * 100}%`, width: `${reservedPct * 100}%` }" />
        <b v-for="k in ticks" :key="k" class="tick" :style="{ left: `${k}%` }" />
        <b class="cap" :style="{ left: `${capPct * 100}%` }" />
      </div>
      <!-- quest bar: how many of the potential buys meet every condition right now -->
      <div class="lf-quest" :title="`${readyStocks} of ${waitCards.length} stocks meet every condition`">
        <span class="q"><i :style="{ width: `${waitCards.length ? (readyStocks / waitCards.length) * 100 : 0}%` }" /></span>
        <Transition name="lfn" mode="out-in"><p :key="line" class="lf-say">{{ line }}</p></Transition>
      </div>
    </footer>

    <!-- event pop-ups: real fills only (plus clearly labelled tests); newest first; never cover the lists -->
    <TransitionGroup name="lf-pop" tag="div" class="lf-pops" :style="popsStyle">
      <div v-for="a in alerts.slice(0, portrait ? 1 : 3)" :key="a.id" class="lf-pop" :class="a.kind" @click.stop>
        <div class="flex items-center gap-2">
          <span class="lf-pk">{{ a.kind === 'buy' ? 'Bought' : 'Closed' }}</span><b class="text-lg">{{ a.symbol }}</b><span v-if="names[a.symbol]" class="muted text-xs lf-name" style="max-width: 120px">{{ names[a.symbol] }}</span>
          <span class="lf-sc"><i :style="{ background: sleeveColor(a.strategyId) }" />{{ a.short }}</span>
          <span v-if="a.test" class="lf-test">TEST</span>
          <button class="ml-auto lf-x" title="Dismiss" @click="dismiss(a.id)">✕</button>
        </div>
        <div v-if="a.kind === 'buy'" class="lf-pg">
          <div><span>Fill</span><b class="tabular-nums">{{ a.price?.toFixed(2) ?? '—' }}</b></div>
          <div><span>Size</span><b class="tabular-nums">{{ a.shares ?? '—' }} sh</b></div>
          <div><span>Stop</span><b class="tabular-nums">{{ a.stop?.toFixed(2) ?? '—' }}</b></div>
        </div>
        <div v-else class="lf-pg">
          <div><span>P&amp;L</span><b class="tabular-nums" :class="(a.pnl ?? 0) >= 0 ? 'up' : 'down'">{{ money(a.pnl) }}</b></div>
          <div><span>Return</span><b class="tabular-nums" :class="(a.pnlPct ?? 0) >= 0 ? 'up' : 'down'">{{ a.pnlPct == null ? '—' : pct(a.pnlPct, 1, true) }}</b></div>
          <div><span>Held</span><b class="tabular-nums">{{ heldLabel(a.heldMs) }}</b></div>
        </div>
        <i class="lf-pbar" :style="{ animationDuration: '30s' }" />
      </div>
      <div v-if="alerts.length > (portrait ? 1 : 3)" key="more" class="lf-pmore">+{{ alerts.length - (portrait ? 1 : 3) }} more</div>
    </TransitionGroup>

    <!-- a card (or headline) expands in place toward the center; tap away or ✕ to return -->
    <svg v-if="ex && exJoin" class="lf-join" :class="{ open: ex.open }" :width="W" :height="H" aria-hidden="true">
      <path class="fill" :d="exJoin.fill" /><path class="edge" :d="exJoin.edge" />
    </svg>
    <div v-if="ex" class="lf-ex" :class="[{ open: ex.open, joined: !!exJoin }, 'from-' + ex.side]" :style="exStyle" @click.stop>
      <div class="lf-ex-in">
        <div class="flex items-center gap-3">
          <b class="text-2xl">{{ ex.symbol === 'MARKET' ? 'Market' : ex.symbol }}</b>
          <span v-if="names[ex.symbol]" class="muted">{{ names[ex.symbol] }}</span>
          <i v-if="sectorOf(ex.symbol)" class="lf-sx" :class="secTone(ex.symbol)">{{ sectorOf(ex.symbol) }}</i>
          <span v-if="exPrice" class="tabular-nums text-lg">{{ exPrice.toFixed(2) }}</span>
          <span v-if="news[ex.symbol]" class="lf-pdir" :class="news[ex.symbol].dir">{{ news[ex.symbol].dir === 'bull' ? 'Bullish' : 'Bearish' }} news</span>
          <button class="ml-auto lf-x" title="Close" @click="closeEx">✕</button>
        </div>
        <p v-if="ex.headline" class="lf-ex-head">{{ ex.headline }}</p>
        <div v-if="ex.symbol !== 'MARKET'" class="lf-ex-grid">
          <div>
            <svg viewBox="0 0 600 200" preserveAspectRatio="none" class="lf-big">
              <path :d="exSeries.map((x, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, exSeries.length - 1)) * 600).toFixed(1)} ${yIn(exSeries, x, 200).toFixed(1)}`).join(' ')" />
              <g v-for="l in exLines" :key="l.label">
                <line x1="0" x2="600" :y1="yIn(exSeries, l.v, 200)" :y2="yIn(exSeries, l.v, 200)" :class="l.cls" />
                <text x="596" :y="Math.max(12, yIn(exSeries, l.v, 200) - 4)" text-anchor="end" :class="l.cls">{{ l.label }} {{ l.v.toFixed(2) }}</text>
              </g>
            </svg>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <span v-for="w in exRows" :key="w.key" class="lf-sc"><i :style="{ background: sleeveColor(w.strategyId) }" />{{ w.short }} <span class="muted">{{ tfLabel(w.tf) }}</span></span>
              <span v-if="exTrade" class="lf-sc"><i :style="{ background: sleeveColor(exTrade.strategyId) }" />{{ exTrade.short }} <span class="muted">open</span></span>
            </div>
          </div>
          <div class="lf-ex-side">
            <template v-for="r in exBoard" :key="r._id">
              <div class="lbl">{{ shortOf(r.strategyId) }} · {{ r.met ?? '?' }} of {{ r.of ?? '?' }} conditions</div>
              <ul class="lf-check">
                <li class="ok"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg>{{ r.trigger }}</li>
                <li v-for="m in r.missingNow || []" :key="m" class="no"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="4.5" /></svg>{{ m }}</li>
              </ul>
            </template>
            <div v-if="exTrade" class="lbl">Entry {{ exTrade.entry.toFixed(2) }} · <span :class="exTrade.pnlPct >= 0 ? 'up' : 'down'">{{ pct(exTrade.pnlPct, 1, true) }}</span></div>
          </div>
        </div>
        <div class="lbl mt-1">News</div>
        <ul class="lf-plist">
          <li v-for="(h, k) in exNews" :key="k">
            <div class="flex items-center gap-2 text-xs muted">
              <svg v-if="h.label !== 'neutral'" viewBox="0 0 12 12" class="lf-dir" :class="h.label"><path :d="h.label === 'bullish' ? 'M6 2l4 6H2z' : 'M6 10L2 4h8z'" /></svg>
              <span>{{ h.source }}</span><span>·</span><span>{{ stamp(h.publishedAt) }}</span><span class="ml-auto tabular-nums">{{ h.label === 'neutral' ? 'neutral' : (h.score > 0 ? '+' : '') + h.score.toFixed(2) }}</span>
            </div>
            <p>{{ h.headline }}</p>
          </li>
          <li v-if="!exNews.length" class="muted text-sm">No headlines in the last 3 days.</li>
        </ul>
        <p class="text-[11px] muted">News direction comes from the record-only headline scorer (sentiment_dir@1.0.0). Nothing here trades.</p>
      </div>
    </div>

    <!-- portfolio details: everything the old dashboard page had, one tap away (scrolls inside; auto-closes) -->
    <div v-if="dashOpen" class="lf-dash" @click.stop="closeDash">
      <div class="lf-dash-in" @click.stop>
        <div class="flex items-center gap-3 mb-3"><b class="text-lg">Portfolio details</b><button class="ml-auto lf-x" title="Close" @click="closeDash">✕</button></div>
        <DashboardDetails />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import LquidMark from '../components/LquidMark.vue'
import DashboardDetails from '../components/live/DashboardDetails.vue'
import { lquidApi } from '../api'
import api from '../api/axios'
import { pct } from '../format'
import { sleeveColor } from '../lib/sleeves'
import { padR, LiveEngine, type Geom } from '../lib/live/engine'
import { Drips, type Cue } from '../lib/live/sound'
import { tradeAlerts, heldLabel, type Alert } from '../lib/live/model'
import { filmPath, dropDims, cardCycle } from '../lib/live/film'
import { added, bySymbol, closeness, cycleOf, deriveNodes, deriveTrades, deriveWaiting, moveOf, newsDrops, pageOf, type Headline, type NewsDrop as ND, type TradeItem, type WaitItem } from '../lib/live/model'

/** Hanging news droplet: color = direction, size = importance, tremble = heat. */
/**
 * Card news water: one continuous thin wavy layer clings to the card's top edge and slowly pulls its water into one
 * drop (a smaller neighbour slides in and merges). How far it gets follows importance; big news reaches the glassy
 * teardrop, trembles, falls, and the layer re-forms flat over 30 s. Red/green tint = bearish/bullish; only with a
 * real score. One shared, throttled animation loop drives every card (no per-card timers, no Vue re-renders).
 */
const BW = 44, BH = 36, BMX = 30 // svg box (px); y = 0 is the card's top edge; BMX = where the drop forms
const TD_R = 5.2, TD_L = 17 // the final glassy teardrop (unchanged)
const TD = (c: number) => `M${c - 1.6} 0 C${c - 1.2} 4 ${c - TD_R} ${TD_L - TD_R * 1.6} ${c - TD_R} ${TD_L - TD_R} A${TD_R} ${TD_R} 0 0 0 ${c + TD_R} ${TD_L - TD_R} C${c + TD_R} ${TD_L - TD_R * 1.6} ${c + 1.2} 4 ${c + 1.6} 0Z`
const ndStart = new Map<string, number>() // cycle start per stock: survives page turns (cards remount)
interface NdEntry { sym: string; heat: () => number; water: SVGPathElement; hl: SVGEllipseElement; tear: SVGGElement }
const ndLive = new Set<NdEntry>()
let ndRaf = 0, ndLast = 0
function ndFrame(now: number) {
  ndRaf = ndLive.size ? requestAnimationFrame(ndFrame) : 0
  if (document.hidden || now - ndLast < 1000 / (LiveEngine.slow ? 10 : 24)) return // slow water: ~24 fps (10 on a slow device)
  ndLast = now
  const t = now / 1000, wall = Date.now()
  for (const e of ndLive) ndPaint(e, t, wall)
}
function ndPaint(e: NdEntry, t: number, wall: number) {
  const heat = e.heat()
  const el = reduced ? 1e6 : (wall - (ndStart.get(e.sym) ?? wall)) / 1000
  const c = reduced && heat >= 3 ? { s: 1, taper: 0.85, n: 1, phase: 'ripe' as const, fallU: 0 } : cardCycle(heat, el)
  const fin = { W: BW, mx: BMX, th: 1.9, amp: reduced ? 0 : 0.55, t: reduced ? 0 : t, taper: c.taper, s: c.s, n: c.n, R1: TD_R, Lr: TD_L / TD_R }
  e.water.setAttribute('d', filmPath(fin))
  const dd = dropDims(fin)
  e.hl.setAttribute('cx', f2(BMX - dd.R * 0.38)); e.hl.setAttribute('cy', f2(dd.L * 0.6)); e.hl.setAttribute('rx', f2(Math.max(0.3, dd.R * 0.22))); e.hl.setAttribute('ry', f2(Math.max(0.4, dd.R * 0.36)))
  e.hl.style.opacity = String(c.s > 0.05 && c.phase !== 'fall' ? 0.75 * Math.min(1, c.s * 2) : 0)
  // the glassy final teardrop fades in over the last of the growth, then falls
  const op = c.phase === 'ripe' ? 1 : c.phase === 'fall' ? 1 - Math.pow(c.fallU, 3) : c.phase === 'grow' ? Math.max(0, (c.s - 0.86) / 0.14) : 0
  e.tear.style.opacity = String(op)
  e.tear.setAttribute('transform', c.phase === 'fall' ? `translate(0 ${f2(c.fallU * c.fallU * (BH - 4))})` : '')
  e.tear.classList.toggle('ripe', c.phase === 'ripe' && !reduced)
}
const f2 = (v: number) => (Math.round(v * 100) / 100).toString()
const NewsDrop = defineComponent({
  props: { d: { type: Object as () => ND, required: true }, arriving: Boolean },
  emits: ['open'],
  setup(p, { emit }) {
    if (!ndStart.has(p.d.symbol)) ndStart.set(p.d.symbol, Date.now())
    const water = ref<SVGPathElement>(), hl = ref<SVGEllipseElement>(), tear = ref<SVGGElement>()
    let entry: NdEntry | null = null
    onMounted(() => {
      entry = { sym: p.d.symbol, heat: () => p.d.heat, water: water.value!, hl: hl.value!, tear: tear.value! }
      ndLive.add(entry); ndPaint(entry, performance.now() / 1000, Date.now())
      if (!ndRaf) ndRaf = requestAnimationFrame(ndFrame)
    })
    onBeforeUnmount(() => { if (entry) ndLive.delete(entry) })
    watch(() => p.arriving, (arr, was) => { if (arr && !was) ndStart.set(p.d.symbol, Date.now()) })
    return () => h('button', {
      class: ['lf-nd', p.d.dir],
      style: { width: BW + 'px', height: BH + 'px' },
      title: `${p.d.dir === 'bull' ? 'Bullish' : 'Bearish'} news · tap for headlines`,
      onClick: (e: MouseEvent) => { e.stopPropagation(); emit('open', e) },
    }, [h('svg', { viewBox: `0 0 ${BW} ${BH}`, width: BW, height: BH }, [
      h('path', { ref: water, class: 'water', 'fill-rule': 'nonzero', fill: `url(#lqw-${p.d.dir})` }),
      h('g', { ref: tear, class: 'tear', style: { opacity: 0 } }, [h('g', { class: 'q' }, [h('path', { d: TD(BMX), class: 'body' }), h('ellipse', { cx: BMX - 2, cy: TD_L - TD_R - 1.5, rx: 1.3, ry: 2.2, class: 'thl' })])]),
      h('ellipse', { ref: hl, class: 'hl' }),
    ])])
  },
})

/** Easy knobs. */
const DROP_MS = 5 * 60_000 // the center drop falls every 5 minutes (t2360u)
const PAGE_DWELL_MS = 15_000 // each list page stays this long
const PAGE_RESUME_MS = 30_000 // after a page dot is clicked, auto-rotation resumes this long after the last click
const route = useRoute()
const preview = route.query.preview === '1'
const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const root = ref<HTMLElement>()
const cv = ref<HTMLCanvasElement>()
const prov = shallowRef<any>(null)
const pf = shallowRef<any>(null)
const status = shallowRef<any>(null)
const newsRows = shallowRef<Headline[]>([])
const marketRows = shallowRef<Headline[]>([])
const W = ref(1920), H = ref(1080)
const now = ref(Date.now())
const skew = ref(0)
const hits = reactive(new Set<string>())
const incoming = reactive(new Set<string>())
const arriving = reactive(new Set<string>())
const sparks = reactive<Record<string, number[]>>({})
const hold = reactive({ wait: false, trades: false })
const pages = reactive({ wait: 0, trades: 0 })
const fs = ref(false)
const idleUi = ref(false)
const slotGlow = ref(false)
let engine: LiveEngine | null = null

const portrait = computed(() => H.value > W.value * 1.1)
const waiting = computed<WaitItem[]>(() => deriveWaiting(prov.value, pf.value))
const trades = computed<TradeItem[]>(() => deriveTrades(pf.value))
// cards: one per stock (a stock under several strategies shows a dot per strategy, closest first)
const waitCards = computed(() => bySymbol(waiting.value, (w) => ({ id: w.strategyId, short: w.short, kind: w.kind, met: w.met, of: w.of, tf: w.tf })))
const tradeCards = computed(() => bySymbol(trades.value, (t) => ({ id: t.strategyId, short: t.short, kind: 'open', met: 1, of: 1, tf: '' })))
const anyIn = (set: Set<string>, keys: string[]) => keys.some((k) => set.has(k))
const stratLabel = (c: { short: string; strats: { short: string }[] }) => (c.strats.length > 1 ? `${c.short} +${c.strats.length - 1}` : c.short)
const nodes = computed(() => deriveNodes(prov.value, pf.value))
const mood = computed(() => (status.value?.market ? { up: !!status.value.market.uptrend } : null))
const moves = computed(() => {
  const m: Record<string, number | null> = {}
  for (const w of waiting.value) m[w.symbol] = moveOf(w.spark)
  for (const t of trades.value) m[t.symbol] = moveOf([...(sparks[t.symbol] || []), t.price])
  return m
})
const news = computed(() => newsDrops(newsRows.value, moves.value, now.value))

/* ---------- layout (auto-fits, never scrolls) ---------- */
const TOP = 52
/** Every top-row piece (first card in each list, Portfolio, Sectors, the detail pop-out) starts on this one line. */
const ROW = TOP + 44, HEAD = 30
const riverH = computed(() => 0) // the river is gone (v3): bought cards slide across instead
const footH = computed(() => (portrait.value ? 62 : 72))
const stage = computed(() => ({ top: TOP, bottom: H.value - riverH.value - footH.value }))
const S = computed(() => Math.min(1.25, Math.max(0.55, Math.min(W.value / 1920, H.value / 1080) * (portrait.value ? 1.5 : 1))))
const laneW = computed(() => (portrait.value ? W.value * 0.45 : Math.min(420, W.value * 0.22)))
const geom = computed<Geom | null>(() => {
  const w = W.value, st = stage.value, sh = st.bottom - st.top, s = S.value
  const centerH = portrait.value ? sh * 0.55 : sh
  // v4: the drop forms out of the header's bottom edge; the hub-and-spoke council lies on a tilted pool
  const anchor = { x: w / 2, y: TOP }
  const tilt = 0.4
  const hub = { x: w / 2, y: st.top + centerH * (portrait.value ? 0.66 : 0.68), r: Math.max(40, 74 * s) }
  const free = portrait.value ? w * 0.42 : (w - 2 * (w * 0.025 + laneW.value + 28)) / 2
  const nodeR = Math.min(free * 0.86, (centerH * (portrait.value ? 0.3 : 0.27)) / tilt)
  const list = nodes.value
  const ns = list.map((n, i) => {
    const a = -Math.PI / 2 + (Math.PI * 2 * (i + 0.5)) / Math.max(1, list.length)
    const depth = (Math.sin(a) + 1) / 2 // 0 = back, 1 = front
    return { x: hub.x + Math.cos(a) * nodeR, y: hub.y + Math.sin(a) * nodeR * tilt, lit: n.likely > 0 ? 1 : 0, usage: n.usage, s: 0.74 + 0.36 * depth }
  })
  return { w, h: H.value, anchor, filmW: Math.max(160, 300 * s), rMax: Math.max(18, 34 * s), hub, poolR: nodeR * 1.18, tilt, nodes: ns }
})
function laneRect(which: 'wait' | 'trades') {
  const w = W.value, st = stage.value, sh = st.bottom - st.top
  if (portrait.value) {
    const top = st.top + sh * 0.57, hgt = sh * 0.43
    return which === 'wait' ? { left: w * 0.03, top, width: laneW.value, height: hgt } : { left: w * 0.52, top, width: laneW.value, height: hgt }
  }
  const top = ROW - HEAD, height = st.bottom - top
  return which === 'wait' ? { left: w * 0.025, top, width: laneW.value, height } : { left: w - w * 0.025 - laneW.value, top, width: laneW.value, height }
}
const laneStyle = (k: 'wait' | 'trades') => { const r = laneRect(k); return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' } }
const footStyle = computed(() => ({ top: stage.value.bottom + 'px', height: footH.value + 'px' }))
/**
 * Strategy label beside its floating pad: front-row labels sit below the pad, back-row labels above it on narrow
 * screens (so neighbours never collide), and labels near a screen edge anchor inward so they stay on screen.
 */
function labelStyle(i: number) {
  const g = geom.value, n = g?.nodes[i]
  if (!g || !n) return { display: 'none' }
  const narrow = W.value < 700, back = n.y < g.hub.y - 4
  const pad = padR(g, n.s)
  const fs = (narrow ? 10 : 11) * (narrow ? Math.min(1, 0.85 + 0.15 * n.s) : n.s)
  const top = narrow && back ? n.y - pad * 0.42 - pad * g.tilt - 4 : n.y + pad * g.tilt + 5
  const st: Record<string, string | number> = { top: top + 'px', fontSize: fs + 'px', zIndex: Math.round(n.s * 10) }
  const tx = narrow && back ? '-100%' : '0'
  if (n.x < W.value * 0.18) { st.left = Math.max(4, n.x - 24) + 'px'; st.transform = `translateY(${tx})` }
  else if (n.x > W.value * 0.82) { st.right = Math.max(4, W.value - n.x - 24) + 'px'; st.transform = `translateY(${tx})` }
  else { st.left = n.x + (narrow ? Math.sign(n.x - g.hub.x) * 7 : 0) + 'px'; st.transform = `translate(-50%, ${tx})` }
  return st
}
const pos = (p: any, dx = 0, dy = 0) => (p ? { left: p.x + dx + 'px', top: p.y + dy + 'px' } : { display: 'none' })
const cardH = computed(() => (portrait.value ? 50 : 62))
const capOf = (k: 'wait' | 'trades') => Math.max(1, Math.floor((laneRect(k).height - 52) / (cardH.value + 8)))
// pinned = genuinely hot: an order for the next open or strong news (closeness already orders page one)
const isPinnedW = (w: WaitItem) => w.kind === 'order' || (news.value[w.symbol]?.heat ?? 0) >= 2
const wPage = computed(() => pageOf(waitCards.value, capOf('wait'), pages.wait, isPinnedW))
const tPage = computed(() => pageOf(tradeCards.value, capOf('trades'), pages.trades, (t) => (news.value[t.symbol]?.heat ?? 0) >= 2))
const emptySlots = computed(() => (trades.value.length ? 0 : Math.min(3, capOf('trades'))))
const tfLabel = (tf: string) => ({ daily: '1D', weekly: '1W', '1h': '1H', '4h': '4H' } as Record<string, string>)[tf] ?? tf

/* ---------- side panels: KPIs and sectors ---------- */
function sideStyle(side: 'left' | 'right') {
  const pad = W.value * 0.025, lw = laneW.value, gap = 28
  const inner = pad + lw + gap, outer = W.value / 2 - (feedW.value / 2) - 24
  const width = Math.max(200, Math.min(340, outer - inner))
  const left = side === 'left' ? inner : W.value - inner - width
  return { left: left + 'px', top: ROW + 'px', width: width + 'px' }
}
const usd0 = (v: number | null | undefined) => (v == null ? '—' : `$${Math.round(v).toLocaleString()}`)
const signedUsd = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}$${Math.abs(Math.round(v)).toLocaleString()}`)
const tone = (v: number | null | undefined) => (v == null || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'up' : 'down')
const openPnl = computed(() => (pf.value?.open || []).reduce((a: number, x: any) => a + (x.unrealized ?? 0), 0))
// realized since start = equity − starting equity − what is still open (fees and partials included, as booked)
const realized = computed(() => (pf.value?.ready ? pf.value.equity - pf.value.startingEquity - openPnl.value : null))
// same attention rules as the old dashboard status line: a pause, or any failing health check (details one tap away)
const health = shallowRef<any>(null)
const CHECK_TEXT: Record<string, string> = { marketData: 'Price data is behind the last close', dailyJob: 'The nightly job did not finish', intradayJob: 'The hourly job failed', paperAccounts: 'The portfolio is behind the last close', database: 'The database is not answering' }
const attentionList = computed(() => {
  const out: string[] = []
  if (pf.value?.paused) out.push(`New entries paused: ${pf.value.pauseReason || 'drawdown rule'}`)
  for (const [k, c] of Object.entries((health.value?.checks || {}) as Record<string, any>)) if (!c.ok) out.push(CHECK_TEXT[k] || k)
  return out
})
const attention = computed(() => (attentionList.value.length ? `${attentionList.value[0]}${attentionList.value.length > 1 ? ` (+${attentionList.value.length - 1} more)` : ''} · tap for details` : ''))
const statusText = computed(() => {
  const c = prov.value?.counts
  return c ? `Waiting: ${c.likely} likely, ${c.confirmed} confirmed · ${trades.value.length} open` : `${trades.value.length} open`
})
const sec = shallowRef<{ asOf: string; sectors: { sector: string; n: number; day: number; week: number }[]; bySymbol: Record<string, { sector: string; day: number | null; week: number | null }> } | null>(null)
const secSector = ref<Record<string, string>>({})
const sectorOf = (sym: string) => sec.value?.bySymbol?.[sym]?.sector ?? secSector.value[sym] ?? ''
const SEC_SHORT: Record<string, string> = { Technology: 'Tech', 'Consumer Discretionary': 'Discretionary', 'Health Care': 'Health', Finance: 'Finance', Industrials: 'Industrials', Energy: 'Energy', Utilities: 'Utilities', 'Consumer Staples': 'Staples', Telecommunications: 'Telecom', 'Real Estate': 'Real estate', 'Basic Materials': 'Materials' }
const secShort = (x: string) => SEC_SHORT[x] ?? x
const secTone = (sym: string) => { const x = sec.value?.sectors?.find((r) => r.sector === sectorOf(sym)); return x ? (x.day > 0 ? 'up' : x.day < 0 ? 'down' : '') : '' }
const secMax = computed(() => ({ day: Math.max(0.005, ...(sec.value?.sectors || []).map((x) => Math.abs(x.day))), week: Math.max(0.01, ...(sec.value?.sectors || []).map((x) => Math.abs(x.week))) }))
const barStyle = (v: number, max: number) => { const w = Math.min(50, (Math.abs(v) / max) * 50); return v >= 0 ? { left: '50%', width: w + '%' } : { left: 50 - w + '%', width: w + '%' } }
const navOpen = ref(false)
const navLinks = [{ to: '/trades', label: 'Trades' }, { to: '/stocks', label: 'Stocks' }, { to: '/strategy', label: 'Strategies' }, { to: '/paper', label: 'Sleeves' }, { to: '/lab', label: 'Lab' }]
const dashOpen = ref(false)
let dashTimer: any
function openDash() { dashOpen.value = true; clearTimeout(dashTimer); dashTimer = setTimeout(closeDash, 5 * 60_000) }
function closeDash() { dashOpen.value = false; clearTimeout(dashTimer) }

/* ---------- bar, narration ---------- */
const equity = computed(() => pf.value?.equity || 1)
const investedPct = computed(() => Math.min(1, (pf.value?.invested ?? 0) / equity.value))
const reservedPct = computed(() => Math.min(1 - investedPct.value, (pf.value?.reserved ?? 0) / equity.value))
const capPct = computed(() => pf.value?.alloc?.maxDeployedPct ?? 0.8)
const ticks = computed(() => { const step = (pf.value?.alloc?.maxPositionPct ?? 0.05) * 100; const out: number[] = []; for (let k = step; k < 100; k += step) out.push(k); return out })
const clock = computed(() => new Date(now.value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
const stamp = (x: string) => { const d = new Date(x); return d.toDateString() === new Date(now.value).toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) }
const lineIx = ref(0)
const lastSay = ref<string | null>(null)
const lines = computed(() => {
  const out: string[] = []
  if (lastSay.value) out.push(lastSay.value)
  const top = [...nodes.value].sort((a, b) => b.likely - a.likely)[0]
  if (top?.likely) out.push(`${top.short} is watching ${top.likely} ${top.likely === 1 ? 'stock' : 'stocks'}`)
  const ready = waiting.value.filter((w) => w.kind === 'likely' && closeness(w) >= 1).length
  if (ready) out.push(`${ready} ${ready === 1 ? 'stock meets' : 'stocks meet'} every condition right now`)
  const orders = waiting.value.filter((w) => w.kind === 'order').length
  if (orders) out.push(`${orders} ${orders === 1 ? 'order fills' : 'orders fill'} at the next open`)
  const hot = Object.values(news.value).filter((d) => d.heat >= 2 && (waiting.value.some((w) => w.symbol === d.symbol) || trades.value.some((t) => t.symbol === d.symbol)))
  if (hot.length) out.push(`${hot[0].symbol} has ${hot[0].dir === 'bull' ? 'bullish' : 'bearish'} news`)
  out.push(trades.value.length ? `${trades.value.length} open ${trades.value.length === 1 ? 'trade' : 'trades'}` : 'No open trades. All in cash.')
  if (!prov.value?.marketOpen) out.push('Market closed. Tonight’s run settles the list.')
  return out
})
const readyStocks = computed(() => new Set(waiting.value.filter((w) => closeness(w) >= 1).map((w) => w.symbol)).size)
const line = computed(() => lines.value[lineIx.value % Math.max(1, lines.value.length)] ?? '')

/* ---------- sparks ---------- */
async function loadSpark(sym: string) {
  if (sparks[sym]) return
  sparks[sym] = []
  try { sparks[sym] = ((await lquidApi.stock(sym)).data.chart || []).slice(-30).map((b: any) => b.c) } catch { /* flat */ }
}
function sparkD(series: number[] | undefined, w: number, hh: number) {
  const v = (series || []).filter((x) => isFinite(x))
  if (v.length < 2) return `M0 ${hh / 2} L${w} ${hh / 2}`
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1
  return v.map((x, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * w).toFixed(1)} ${(hh - 2 - ((x - lo) / span) * (hh - 4)).toFixed(1)}`).join(' ')
}
const yOf = (series: number[], x: number) => { const lo = Math.min(...series, x), hi = Math.max(...series, x), span = hi - lo || 1; return 26 - ((x - lo) / span) * 24 }
const hp = (t: TradeItem) => { const top = t.target ?? t.entry * 1.1; return Math.max(0, Math.min(1, (t.price - (t.stop ?? 0)) / (top - (t.stop ?? 0) || 1))) }

/* ---------- news feed (top-down through the center) ---------- */
interface FeedItem { id: number; symbol: string; headline: string; label: string; kind: 'stock' | 'market'; y: number; state: 'fall' | 'hang' | 'collapse'; hangLeft: number; el?: HTMLElement | null }
const feed = ref<FeedItem[]>([])
const feedW = computed(() => Math.min(380, (geom.value?.hub.r ?? 60) * 6))
const feedX = computed(() => W.value / 2 - feedW.value / 2)
const feedTop = computed(() => (geom.value ? geom.value.anchor.y + (geom.value.rMax * 2.6) : 160))
const feedBottom = computed(() => (geom.value ? geom.value.hub.y - geom.value.poolR * geom.value.tilt - 34 : 500))
const feedEls = new Map<number, HTMLElement>()
const feedRef = (id: number, el: any) => { if (el) feedEls.set(id, el as HTMLElement); else feedEls.delete(id) }
let feedId = 0, feedIx = 0, feedSpawn = 0, feedPaused = 0, feedHold = false
const onCards = () => new Set([...wPage.value.shown.map((w) => w.symbol), ...tPage.value.shown.map((t) => t.symbol)])
function feedQueue(): Headline[] {
  const rel = newsRows.value.filter((r) => r.headline && onCards().has(r.symbol)).slice(0, 12)
  const mkt = marketRows.value.filter((r) => r.headline).slice(0, 10)
  const out: Headline[] = []
  for (let k = 0; k < Math.max(rel.length, mkt.length); k++) { if (rel[k]) out.push(rel[k]); if (mkt[k]) out.push(mkt[k]) }
  return out
}
function feedStep(dt: number) {
  if (portrait.value || reduced) return
  const span = feedBottom.value - feedTop.value
  if (span < 80 || feedHold) return
  const speed = span / 13 // ~13 s from top to bottom
  if (feedPaused > 0) feedPaused -= dt
  feedSpawn -= dt
  const q = feedQueue()
  const topY = Math.min(9999, ...feed.value.filter((f) => f.state === 'fall').map((f) => f.y))
  if (feedSpawn <= 0 && feedPaused <= 0 && topY > 120 && q.length && feed.value.length < 4) {
    const h_ = q[feedIx++ % q.length]
    feed.value = [...feed.value, { id: ++feedId, symbol: h_.symbol, headline: h_.headline, label: h_.label, kind: h_.symbol === 'MARKET' ? 'market' : 'stock', y: 0, state: 'fall', hangLeft: 0 }]
    feedSpawn = 4.2
  }
  let changed = false
  for (const f of feed.value) {
    const el = feedEls.get(f.id)
    if (f.state === 'fall') {
      if (feedPaused <= 0) f.y += speed * dt
      // a stock headline about a card on screen hangs mid-way, the feed pauses, then it collapses into the card's droplet
      if (f.kind === 'stock' && f.y > span * 0.42 && !f.hangLeft && news.value[f.symbol]) { f.state = 'hang'; f.hangLeft = 3.5; feedPaused = 3.5; changed = true }
      if (f.y > span) { f.state = 'collapse'; f.hangLeft = -1 }
      if (el) { const a = Math.min(1, f.y / 40, (span - f.y) / 50); el.style.opacity = String(Math.max(0, a) * (f.kind === 'market' ? 0.5 : 0.9)); el.style.transform = `translateY(${feedTop.value + f.y}px)` }
    } else if (f.state === 'hang') {
      f.hangLeft -= dt
      if (f.hangLeft <= 0) { f.state = 'collapse'; changed = true; collapseTo(f, el) }
    }
  }
  const before = feed.value.length
  const keep = feed.value.filter((f) => !(f.state === 'collapse' && f.hangLeft === -1 && (f.y > span || !f.el)))
  if (keep.length !== before || changed) feed.value = keep.filter((f) => !(f.state === 'collapse' && f.hangLeft < -0.5))
}
function collapseTo(f: FeedItem, el?: HTMLElement | null) {
  const card = root.value?.querySelector(`[data-key$="|${CSS.escape(f.symbol)}"]`)
  if (!el || !card || !root.value) { f.hangLeft = -1; return }
  const o = root.value.getBoundingClientRect(), r = card.getBoundingClientRect(), e = el.getBoundingClientRect()
  const tx = r.left - o.left + 14 - (e.left - o.left + e.width / 2), ty = r.bottom - o.top - (e.top - o.top + e.height / 2)
  el.style.transition = 'transform .9s cubic-bezier(.5,0,.2,1), opacity .9s'
  el.style.transform = `translateY(${feedTop.value + f.y}px) translate(${tx}px, ${ty}px) scale(.06)`
  el.style.opacity = '0'
  setTimeout(() => { arriving.add(f.symbol); setTimeout(() => arriving.delete(f.symbol), 1600); f.hangLeft = -1; feed.value = feed.value.filter((x) => x.id !== f.id) }, 900)
}
let feedRaf = 0, feedLast = 0
function feedLoop(t: number) { feedRaf = requestAnimationFrame(feedLoop); const dt = Math.min(0.1, (t - (feedLast || t)) / 1000); feedLast = t; feedStep(dt) }

/* ---------- sound + pop-ups ---------- */
const drips = new Drips(reduced)
const snd = reactive({ on: drips.on, vol: drips.vol, chosen: drips.chosen })
const sndOpen = ref(false)
function soundSet(on: boolean) { drips.set(on); Object.assign(snd, { on: drips.on, vol: drips.vol, chosen: true }); if (on) setTimeout(() => drips.play('confirm'), 60) }
function soundVol(v: number) { drips.set(drips.on, v); snd.vol = v }
const unlockOnce = () => drips.unlock() // a remembered "on" still needs one tap after reload (browser rule)
const alerts = ref<Alert[]>([])
const alertTimers = new Map<string, any>()
function pushAlert(a: Alert) {
  if (alerts.value.some((x) => x.id === a.id)) return
  alerts.value = [a, ...alerts.value]
  drips.play(a.kind === 'buy' ? 'buy' : a.kind)
  arm(a.id, 30000)
}
// while a card is expanded (and covers the pop-ups) their 30 s clock waits
function arm(id: string, ms: number) { clearTimeout(alertTimers.get(id)); alertTimers.set(id, setTimeout(() => (ex.value ? arm(id, 5000) : dismiss(id)), ms)) }
function dismiss(id: string) { clearTimeout(alertTimers.get(id)); alertTimers.delete(id); alerts.value = alerts.value.filter((x) => x.id !== id) }
const money = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: 0 })}`)
const popsStyle = computed(() => {
  if (portrait.value) return { left: '10px', right: '10px', bottom: '56px' }
  const pad = W.value * 0.025, lw = laneW.value, w = Math.min(380, W.value - 2 * (pad + lw + 40))
  return { left: (W.value - w) / 2 + 'px', width: w + 'px', top: TOP + 8 + 'px' }
})
const tests = [
  { id: 'buy', label: 'Bought' }, { id: 'win', label: 'Closed +' }, { id: 'loss', label: 'Closed −' },
  { id: 'newsBull', label: 'Bullish news' }, { id: 'newsBear', label: 'Bearish news' }, { id: 'confirm', label: 'Confirmed' },
] as const
let testN = 0
function runTest(id: string) {
  drips.unlock()
  if (id === 'newsBull' || id === 'newsBear' || id === 'confirm') { drips.play(id as Cue); return }
  const w = waiting.value.find((x) => x.price) // real symbol and price for realism; values are labelled TEST
  const px = w?.price ?? 100, sym = w?.symbol ?? 'TEST'
  const base = { symbol: sym, strategyId: w?.strategyId ?? '', short: w?.short ?? 'Strategy', at: Date.now(), shares: 40, entry: px, test: true }
  if (id === 'buy') pushAlert({ ...base, id: `test${++testN}`, kind: 'buy', price: px, stop: +(px * 0.93).toFixed(2) })
  else { const out = id === 'win' ? px * 1.062 : px * 0.955; pushAlert({ ...base, id: `test${++testN}`, kind: id as 'win' | 'loss', price: out, stop: null, pnl: (out - px) * 40, pnlPct: out / px - 1, heldMs: (id === 'win' ? 4.2 : 1.6) * 86400000 }) }
}
let prevOpenRaw: any[] | null = null, prevConfirmed: Set<string> | null = null, prevNewsKeys: Set<string> | null = null

/* ---------- in-place expansion ---------- */
const names = ref<Record<string, string>>({})
const bigCharts = reactive<Record<string, number[]>>({})
const ex = ref<{ kind: 'stock' | 'news'; symbol: string; side: string; headline?: string; from: { left: number; top: number; width: number; height: number }; open: boolean; cardGone?: boolean } | null>(null)
let exTimer: any
const shortOf = (id: string) => pf.value?.sleeves?.find((x: any) => x.id === id)?.short ?? id
function openEx(o: { kind: 'stock' | 'news'; symbol: string; side: string; headline?: string }, e: MouseEvent) {
  const el = (e.currentTarget as HTMLElement)?.closest('.lf-wc, .lf-tc, .lf-fi') as HTMLElement | null
  const r0 = root.value!.getBoundingClientRect(), r = el?.getBoundingClientRect()
  const from = r ? { left: r.left - r0.left, top: r.top - r0.top, width: r.width, height: r.height } : { left: W.value / 2, top: H.value / 2, width: 1, height: 1 }
  const swap = !!ex.value && ex.value.side === o.side
  ex.value = { ...o, from, open: swap }
  if (!swap) requestAnimationFrame(() => requestAnimationFrame(() => { if (ex.value) ex.value.open = true }))
  feedHold = true
  if (o.symbol !== 'MARKET' && !bigCharts[o.symbol]) lquidApi.stock(o.symbol).then((x) => (bigCharts[o.symbol] = (x.data.chart || []).slice(-90).map((b: any) => b.c))).catch(() => {})
  clearTimeout(exTimer); exTimer = setTimeout(closeEx, 120000) // an unattended screen never stays frozen
}
function closeEx() { clearTimeout(exTimer); if (!ex.value) return; ex.value.open = false; setTimeout(() => { if (ex.value && !ex.value.open) { ex.value = null; feedHold = false } }, 300) }
/** The detail pops out beside its card: to the right of a Potential buy, to the left of a trade; lists stay visible. */
const exBox = computed(() => {
  const e = ex.value
  if (!e) return null
  if (portrait.value) return { left: 10, top: TOP + 8, width: W.value - 20, height: H.value - TOP - 18 }
  const pad = W.value * 0.025, lw = laneW.value, gap = 16
  // never cover the KPI / sector panels on the far side: stop short of them
  const sideW = parseFloat(sideStyle('right').width)
  const room = W.value - 2 * (pad + lw + gap) - (portrait.value ? 0 : sideW + 12)
  const width = Math.max(300, Math.min(720, room))
  // pinned to the top of the column; it reaches down far enough to meet the selected card, so it reads as one piece
  const top = ROW
  const cardBottom = e.from.top + e.from.height + 14
  const height = Math.min(stage.value.bottom - top, Math.max(Math.min(560, stage.value.bottom - top), cardBottom - top))
  const left = e.side === 'left' ? pad + lw + gap : e.side === 'right' ? W.value - pad - lw - gap - width : (W.value - width) / 2
  return { left, top, width, height }
})
/** Rounded outline through an orthogonal polygon: convex and concave corners alike get smooth circular joins. */
function roundPoly(pts: [number, number, number][]) {
  const p: [number, number, number][] = []
  for (const q of pts) { const l = p[p.length - 1]; if (!l || Math.abs(l[0] - q[0]) + Math.abs(l[1] - q[1]) > 0.5) p.push(q) }
  if (p.length > 1 && Math.abs(p[0][0] - p[p.length - 1][0]) + Math.abs(p[0][1] - p[p.length - 1][1]) <= 0.5) p.pop()
  const v = p.filter((q, i) => { const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length]; return Math.abs((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0])) > 0.01 })
  const n = v.length, k = 0.5523
  let d = ''
  for (let i = 0; i < n; i++) {
    const a = v[(i + n - 1) % n], q = v[i], b = v[(i + 1) % n]
    const la = Math.hypot(q[0] - a[0], q[1] - a[1]), lb = Math.hypot(b[0] - q[0], b[1] - q[1])
    const r = Math.min(q[2], la / 2, lb / 2)
    const ux = (q[0] - a[0]) / la, uy = (q[1] - a[1]) / la, wx = (b[0] - q[0]) / lb, wy = (b[1] - q[1]) / lb
    const p1 = [q[0] - ux * r, q[1] - uy * r], p2 = [q[0] + wx * r, q[1] + wy * r]
    d += `${i ? 'L' : 'M'}${p1[0].toFixed(1)} ${p1[1].toFixed(1)}C${(p1[0] + ux * r * k).toFixed(1)} ${(p1[1] + uy * r * k).toFixed(1)} ${(p2[0] - wx * r * k).toFixed(1)} ${(p2[1] - wy * r * k).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return d + 'Z'
}
/**
 * The selected card, the bridge and the detail pop-out are drawn as ONE outlined shape (buys open right, trades open
 * left): `edge` traces the whole union, `fill` paints bridge + panel (the card keeps its own surface underneath).
 */
const exJoin = computed(() => {
  const e = ex.value, b = exBox.value
  if (!e || !b || portrait.value || e.side === 'center') return null
  const o = 0.5, P = { l: b.left + o, t: b.top + o, r: b.left + b.width - o, b: b.top + b.height - o }
  const R = 18, Rc = 14, J = 12
  if (e.cardGone) { const d = roundPoly([[P.l, P.t, R], [P.r, P.t, R], [P.r, P.b, R], [P.l, P.b, R]]); return { edge: d, fill: d } }
  const C = { l: e.from.left + o, t: Math.max(P.t, e.from.top + o), r: e.from.left + e.from.width - o, b: Math.min(P.b, e.from.top + e.from.height - o) }
  if (e.side === 'left') { // buys: card on the left, panel to its right
    const shape = (cl: number, rc: number): [number, number, number][] => [[cl, C.t, rc], [P.l, C.t, J], [P.l, P.t, R], [P.r, P.t, R], [P.r, P.b, R], [P.l, P.b, R], [P.l, C.b, J], [cl, C.b, rc]]
    return { edge: roundPoly(shape(C.l, Rc)), fill: roundPoly(shape(C.r - 2, 0)) }
  }
  const shape = (cr: number, rc: number): [number, number, number][] => [[P.l, P.t, R], [P.r, P.t, R], [P.r, C.t, J], [cr, C.t, rc], [cr, C.b, rc], [P.r, C.b, J], [P.r, P.b, R], [P.l, P.b, R]]
  return { edge: roundPoly(shape(C.r, Rc)), fill: roundPoly(shape(C.l + 2, 0)) }
})
/** Keep the outline on the selected card while lists page or resize; if the card pages away, outline the panel alone. */
function syncFrom() {
  const e = ex.value
  if (!e || e.side === 'center' || !root.value) return
  const el = root.value.querySelector(e.side === 'left' ? '.lf-wc.sel' : '.lf-tc.sel') as HTMLElement | null
  const op = el ? +getComputedStyle(el.closest('.lf-cards') as HTMLElement).opacity : 0
  if (!el || op < 0.5) { if (!e.cardGone) e.cardGone = true; return }
  const r0 = root.value.getBoundingClientRect(), r = el.getBoundingClientRect()
  const f = { left: r.left - r0.left, top: r.top - r0.top, width: r.width, height: r.height }
  if (e.cardGone || Math.abs(f.left - e.from.left) + Math.abs(f.top - e.from.top) + Math.abs(f.width - e.from.width) + Math.abs(f.height - e.from.height) > 0.5) { e.from = f; e.cardGone = false }
}
let syncTimer: any = setInterval(syncFrom, 200)
onBeforeUnmount(() => clearInterval(syncTimer))
const exStyle = computed(() => { const b = exBox.value; return b ? { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' } : {} })
const exRows = computed(() => (ex.value ? waiting.value.filter((w) => w.symbol === ex.value!.symbol) : []))
const exTrade = computed(() => (ex.value ? trades.value.find((t) => t.symbol === ex.value!.symbol) ?? null : null))
const exBoard = computed(() => (ex.value ? (prov.value?.board || []).filter((r: any) => r.symbol === ex.value!.symbol && (r.status === 'likely' || r.status === 'confirmed')) : []))
const exPrice = computed(() => exTrade.value?.price ?? exRows.value[0]?.price ?? null)
const exSeries = computed(() => { const sym = ex.value?.symbol ?? ''; const b = bigCharts[sym] || exRows.value[0]?.spark || []; return exPrice.value ? [...b, exPrice.value] : b })
const exLines = computed(() => {
  const out: { label: string; v: number; cls: string }[] = []
  const w = exRows.value[0]
  if (w?.firstPrice) out.push({ label: 'flagged at', v: w.firstPrice, cls: 'l-flag' })
  const t = exTrade.value
  if (t) { out.push({ label: 'entry', v: t.entry, cls: 'l-entry' }); if (t.stop) out.push({ label: 'stop', v: t.stop, cls: 'l-stop' }); if (t.target) out.push({ label: 'target', v: t.target, cls: 'l-flag' }) }
  return out
})
const exNews = computed(() => { const sym = ex.value?.symbol; if (!sym) return []; return sym === 'MARKET' ? marketRows.value.slice(0, 8) : newsRows.value.filter((r) => r.symbol === sym).slice(0, 8) })
const yIn = (series: number[], x: number, hh: number) => { const v = [...series, ...exLines.value.map((l) => l.v)]; const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1; return hh - 2 - ((x - lo) / span) * (hh - 4) }
const SMALL = new Set(['of', 'and', 'the', 'for', '&'])
function niceName(x: string) {
  let t = x.replace(/\s*\/[A-Z]{2,3}\/?\s*$/, '').replace(/\s+/g, ' ').trim()
  if (t === t.toUpperCase()) t = t.toLowerCase().split(' ').map((w, i) => (i && SMALL.has(w) ? w : w.length <= 3 && !/[aeiou]/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ')
  return t
}
const decode = (x: string) => { const t = document.createElement('textarea'); t.innerHTML = x; return t.value }

/* ---------- motion ---------- */
const cardEl = (key: string) => root.value?.querySelector(`[data-key="${CSS.escape(key)}"]`) ?? root.value?.querySelector(`[data-keys~="${CSS.escape(key)}"]`) ?? null
/**
 * The drop falls every DROP_MS. If Potential buys gained items since the last drop it splashes out to the strategy
 * nodes that produced them, those nodes flash, and the new cards come into view (page one, glowing). Otherwise it just
 * lands with a soft ripple.
 */
const nodeHit = reactive(new Set<string>())
function dropNow(newKeys: string[], label?: string) {
  if (!engine) return
  if (!newKeys.length) { engine.release([], () => {}, () => {}, true); return }
  const ids = new Set(newKeys.map((k) => k.split('|')[0]))
  const targets = nodes.value.map((n, i) => ({ n, g: geom.value?.nodes[i] })).filter((x) => x.g && ids.has(x.n.id)).map((x) => ({ key: x.n.id, x: x.g!.x, y: x.g!.y }))
  newKeys.forEach((k) => incoming.add(k))
  let left = targets.length
  const reveal = () => {
    pages.wait = 0
    newKeys.forEach((k, i) => setTimeout(() => { incoming.delete(k); hits.add(k); setTimeout(() => hits.delete(k), 1600) }, 140 * i))
  }
  engine.release(targets, (id) => { nodeHit.add(id); setTimeout(() => nodeHit.delete(id), 1400); if (--left <= 0) setTimeout(reveal, 250) }, () => { if (!targets.length) reveal() })
  lastSay.value = label ?? `${newKeys.length} new since the last drop`
}
/** A Waiting card that became a trade slides across the screen into the trades list. */
function slideCard(ghost: HTMLElement, from: DOMRect, key: string | null, onDone: () => void = () => {}) {
  const o = root.value?.getBoundingClientRect()
  if (!o || reduced) { onDone(); return }
  const target = (key ? cardEl(key) : null) ?? root.value!.querySelector('[data-testid=live-trades] .lf-tc, [data-testid=live-trades] .lf-slot')
  const to = target?.getBoundingClientRect()
  if (!to) { onDone(); return }
  const g = ghost.cloneNode(true) as HTMLElement
  g.classList.add('lf-ghost'); g.classList.remove('incoming', 'sel')
  Object.assign(g.style, { position: 'absolute', left: from.left - o.left + 'px', top: from.top - o.top + 'px', width: from.width + 'px', height: from.height + 'px', margin: '0', zIndex: '7' })
  root.value!.appendChild(g)
  const dx = to.left - from.left, dy = to.top - from.top, sx = to.width / from.width
  const a = g.animate([
    { transform: 'translate(0,0) scale(1)', offset: 0 },
    { transform: `translate(${dx * 0.12}px, ${dy * 0.12 - 18}px) scale(1.03)`, offset: 0.18 },
    { transform: `translate(${dx}px, ${dy}px) scale(${sx}, 1)`, offset: 1 },
  ], { duration: 1500, easing: 'cubic-bezier(.55,0,.25,1)', fill: 'forwards' })
  a.onfinish = () => { g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }).onfinish = () => g.remove(); onDone() }
}
const shotOf = (key: string) => { const el = cardEl(key) as HTMLElement | null; return el ? { el: el.cloneNode(true) as HTMLElement, r: el.getBoundingClientRect() } : null }

/* ---------- data ---------- */
let prevWait = new Set<string>(), prevOpen = new Set<string>()
let lastChecked: string | null = null, first = true
let dropKeys = new Set<string>(), dropSlot = -1
async function load() {
  const [a, b] = await Promise.allSettled([lquidApi.provisional(), lquidApi.portfolio()])
  const p = a.status === 'fulfilled' ? a.value.data : prov.value
  const q = b.status === 'fulfilled' ? b.value.data : pf.value
  if (p?.now) skew.value = Date.parse(p.now) - Date.now()
  const before = new Map<string, { el: HTMLElement; r: DOMRect }>()
  for (const w of wPage.value.shown) { const x = shotOf(w.key); if (x) for (const k of w.keys) before.set(k, x) }
  prov.value = p; pf.value = q
  const nowWait = deriveWaiting(p, q), nowOpen = deriveTrades(q)
  for (const t of nowOpen) loadSpark(t.symbol)
  if (!first) {
    await new Promise((r) => requestAnimationFrame(r))
    for (const k of added(prevOpen, nowOpen)) {
      const b = before.get(k)
      lastSay.value = `${k.split('|')[1]} moved into a trade`
      if (b) { incoming.add(k); slideCard(b.el, b.r, k, () => { incoming.delete(k); hits.add(k); setTimeout(() => hits.delete(k), 1400) }) }
    }
  }
  if (b.status === 'fulfilled') {
    for (const a of tradeAlerts(prevOpenRaw, q?.open || [], q?.activity || [], shortOf)) pushAlert(a)
    prevOpenRaw = q?.open || []
  }
  const conf = new Set(nowWait.filter((w) => w.kind === 'confirmed').map((w) => w.key))
  if (prevConfirmed && [...conf].some((k) => !prevConfirmed!.has(k))) drips.play('confirm')
  prevConfirmed = conf
  prevWait = new Set(nowWait.map((w) => w.key)); prevOpen = new Set(nowOpen.map((t) => t.key))
  lastChecked = p?.lastCheckedAt ?? null
  if (first) dropKeys = new Set(nowWait.map((w) => w.key))
  first = false
}
declare const __BUILD_ID__: string
let verTimer: ReturnType<typeof setInterval> | undefined
const markInput = () => { lastInput = Date.now() }
/** Self-update for an unattended screen: a new deploy has a new build id, so reload once to pick it up. */
async function checkVersion() {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return
    const v = await r.json()
    if (!v?.id || typeof __BUILD_ID__ === 'undefined' || v.id === __BUILD_ID__) return
    // never mid-interaction: no open detail, no pop-up, no click/touch in the last 45 s
    if (ex.value || alerts.value.length || Date.now() - lastInput < 45_000) return
    location.reload()
  } catch { /* offline: try again later */ }
}
let lastInput = 0
async function loadSlow() {
  const syms = [...new Set([...waiting.value.map((w) => w.symbol), ...trades.value.map((t) => t.symbol)])]
  const [n, s, x] = await Promise.allSettled([api.get('/lquid/news/live', { params: { symbols: syms.join(','), hours: 72 } }), lquidApi.status(), api.get('/lquid/sectors/live')])
  if (x.status === 'fulfilled') sec.value = x.value.data
  lquidApi.health().then((r) => (health.value = r.data)).catch(() => {})
  if (n.status === 'fulfilled') { const fix = (r: Headline) => ({ ...r, headline: decode(r.headline || '') }); newsRows.value = (n.value.data.stocks || []).map(fix); marketRows.value = (n.value.data.market || []).map(fix); secSector.value = n.value.data.sectors || {}
    names.value = Object.fromEntries(Object.entries(n.value.data.names || {}).map(([k, v]) => [k, niceName(String(v))]))
    const strong = Object.values(news.value).filter((d) => d.heat >= 2)
    const keys = new Set(strong.map((d) => `${d.symbol}|${d.dir}|${d.items[0]?.publishedAt}`))
    if (prevNewsKeys) { const fresh = strong.filter((d) => !prevNewsKeys!.has(`${d.symbol}|${d.dir}|${d.items[0]?.publishedAt}`)); if (fresh.length) drips.play(fresh.some((d) => d.dir === 'bear') ? 'newsBear' : 'newsBull') }
    prevNewsKeys = keys
  }
  if (s.status === 'fulfilled') status.value = s.value.data
}

/* ---------- clocks ---------- */
let pollTimer: any, slowTimer: any, tickTimer: any, sayTimer: any, pageTimer: any
const touchUntil = { wait: 0, trades: 0 }
const touchHold = (k: 'wait' | 'trades') => { touchUntil[k] = Date.now() + 30000 }
let pv0 = performance.now(), pvSplash = false, pvRiver = false // pvRiver = preview slide done
function tick() {
  now.value = Date.now() + skew.value
  if (!engine || !prov.value) return
  if (preview) {
    // preview: a 30 s cycle; the drop splashes to the strategies that have items and a card slides into trades
    const t = ((performance.now() - pv0) / 1000) % 30
    engine.setFill(t < 17.5 ? t / 17.5 : 0, t >= 16 && t < 17.5) // after the release the layer starts again (as in the real cycle)
    if (t >= 17.5 && !pvSplash) { pvSplash = true; dropNow(wPage.value.shown.slice(0, 4).flatMap((w) => w.keys), 'Preview: how new buys arrive') }
    if (t >= 23 && !pvRiver) {
      pvRiver = true
      const w = wPage.value.shown[1]
      const x = w ? shotOf(w.key) : null
      if (x) { lastSay.value = `Preview: ${w!.symbol} sliding into trades shows how a fill travels`; slideCard(x.el, x.r, null, () => { slotGlow.value = true; setTimeout(() => (slotGlow.value = false), 1500) }) }
    }
    if (t < 1) { pvSplash = false; pvRiver = false }
    return
  }
  const slot = Math.floor(now.value / DROP_MS), frac = (now.value % DROP_MS) / DROP_MS
  engine.setFill(frac, frac > 0.96)
  if (dropSlot < 0) { dropSlot = slot; return }
  if (slot !== dropSlot && !engine.busy) {
    dropSlot = slot
    const cur = waiting.value.map((w) => w.key)
    const fresh = cur.filter((k) => !dropKeys.has(k))
    dropKeys = new Set(cur)
    dropNow(fresh)
  }
}
function jump(k: 'wait' | 'trades', page: number) { pages[k] = page; touchUntil[k] = Date.now() + PAGE_RESUME_MS }
function turnPages() {
  const t = Date.now()
  const exSide = ex.value?.side // the list holding the selected card stays put while its detail is open
  if (!hold.wait && exSide !== 'left' && t > touchUntil.wait && wPage.value.pages > 1) pages.wait++
  if (!hold.trades && exSide !== 'right' && t > touchUntil.trades && tPage.value.pages > 1) pages.trades++
}
function schedule() {
  clearTimeout(pollTimer)
  const c = prov.value ? cycleOf(prov.value, now.value) : null
  const ms = !prov.value?.marketOpen ? 5 * 60e3 : c && c.frac >= 0.97 ? 12e3 : 45e3
  pollTimer = setTimeout(async () => { await load().catch(() => {}); schedule() }, ms)
}

/* ---------- screen ---------- */
let ro: ResizeObserver | null = null
let wake: any = null
function measure() {
  if (!root.value) return
  W.value = root.value.clientWidth; H.value = root.value.clientHeight
  requestAnimationFrame(() => { if (engine && geom.value) engine.setGeom(geom.value) })
}
let idleTimer: any
function poke() { idleUi.value = false; clearTimeout(idleTimer); idleTimer = setTimeout(() => (idleUi.value = true), 3500) }
async function toggleFs() { if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); else await root.value?.requestFullscreen?.().catch(() => {}) }
const onFs = () => { fs.value = !!document.fullscreenElement; measure() }
async function keepAwake() { try { wake = await (navigator as any).wakeLock?.request('screen') } catch { wake = null } }
function onVis() {
  if (document.hidden) { engine?.stop(); cancelAnimationFrame(feedRaf); clearTimeout(pollTimer) }
  else { engine?.start(); feedLast = 0; feedRaf = requestAnimationFrame(feedLoop); load().catch(() => {}).finally(schedule); keepAwake() }
}

onMounted(async () => {
  window.addEventListener('pointerdown', unlockOnce, { passive: true })
  if (route.query.details === '1') openDash() // old dashboard deep link (/?details=1) opens the details drill-down
  engine = new LiveEngine(cv.value!, reduced)
  if (preview) (window as any).__lfEngine = engine // preview only: lets QA read the draw cost
  ro = new ResizeObserver(measure); ro.observe(root.value!)
  measure()
  await load().catch(() => {})
  await loadSlow().catch(() => {})
  measure()
  engine.start()
  feedRaf = requestAnimationFrame(feedLoop)
  schedule()
  slowTimer = setInterval(() => { if (!document.hidden) loadSlow().catch(() => {}) }, 5 * 60e3)
  verTimer = setInterval(() => { if (!document.hidden) checkVersion() }, 60_000) // new deploy → quiet reload when idle
  for (const ev of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, markInput, { passive: true })
  tickTimer = setInterval(tick, 250)
  pageTimer = setInterval(turnPages, PAGE_DWELL_MS)
  sayTimer = setInterval(() => { lineIx.value++; if (lineIx.value % 3 === 0) lastSay.value = null }, 9000)
  document.addEventListener('visibilitychange', onVis)
  document.addEventListener('fullscreenchange', onFs)
  keepAwake(); poke()
})
onBeforeUnmount(() => {
  engine?.dispose(); ro?.disconnect(); cancelAnimationFrame(feedRaf)
  for (const t of [pollTimer, exTimer, idleTimer, dashTimer]) clearTimeout(t)
  for (const t of alertTimers.values()) clearTimeout(t)
  window.removeEventListener('pointerdown', unlockOnce)
  for (const t of [slowTimer, tickTimer, sayTimer, pageTimer, verTimer]) clearInterval(t)
  for (const ev of ['pointerdown', 'keydown', 'wheel']) window.removeEventListener(ev, markInput)
  document.removeEventListener('visibilitychange', onVis)
  document.removeEventListener('fullscreenchange', onFs)
  wake?.release?.().catch?.(() => {})
})
</script>

<style scoped>
.lf { position: fixed; inset: 0; overflow: hidden; color: #EDF5EF; user-select: none;
  background: radial-gradient(ellipse 120% 80% at 50% 110%, rgba(0,0,0,0.4), transparent 55%), #07110A; }
.lf.idleUi { cursor: none; }
.lf-canvas { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
.lf-top { position: absolute; top: 0; left: 0; right: 0; height: 52px; display: flex; align-items: center; gap: 14px; padding: 0 24px; z-index: 10; border-bottom: 1px solid rgba(28,51,36,0.7); transition: opacity .8s; }
.idleUi .lf-top { opacity: 0.45; }
.lf-brand { display: flex; align-items: center; gap: 8px; font-weight: 600; letter-spacing: -0.02em; }
.lf-live { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; }
.lf-live i { width: 6px; height: 6px; border-radius: 50%; background: #3ED67A; box-shadow: 0 0 8px #3ED67A; animation: lfpulse 2.4s ease-in-out infinite; }
.lf-mood { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: #8FA396; }
.lf-mood svg { width: 10px; height: 10px; } .lf-mood svg.up { fill: #3ED67A; } .lf-mood svg.down { fill: #E8A0A8; }
.lf-tag { font-size: 11px; color: #8FA396; border: 1px solid #1C3324; border-radius: 999px; padding: 2px 8px; white-space: nowrap; }
.lf-clock { font-size: 13px; color: #8FA396; }
.lf-fs { width: 30px; height: 30px; display: grid; place-items: center; color: #8FA396; border-radius: 8px; }
.lf-fs:hover { color: #EDF5EF; background: rgba(255,255,255,.05); }
.lf-fs svg { width: 18px; height: 18px; }
.idleUi .lf-fs { opacity: 0; }
.portrait .lf-top { gap: 10px; padding: 0 14px; }
.portrait .lf-live, .portrait .lf-mood { display: none; }
.portrait .lf-tag { font-size: 10px; padding: 1px 6px; }
.lf-hubmark { position: absolute; transform: translate(-50%, -50%); z-index: 2; opacity: .85; pointer-events: none; }
.lf-node { position: absolute; transform: translateX(-50%); font-size: 11px; font-weight: 550; letter-spacing: .02em; color: #8FA396; white-space: nowrap; pointer-events: none; z-index: 2; }
.lf-node.lit { color: #EDF5EF; }
.lf-node { display: flex; align-items: baseline; gap: 6px; }
.lf-node .cnt { min-width: 14px; font-size: .9em; font-variant-numeric: tabular-nums; color: #2A4632; font-weight: 700; }
.lf-node .cnt.l { text-align: right; } .lf-node .cnt.r { text-align: left; }
.lf-node .cnt.on { color: #3ED67A; }
.lf-feed { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
.lf-fi { position: absolute; top: 0; display: flex; align-items: flex-start; gap: 7px; font-size: 13px; line-height: 1.35; color: #C9D6CD; opacity: 0; will-change: transform; }
.lf-fi.market { color: #8FA396; font-size: 12px; }
.lf-fi span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.lf-fi.hang { color: #EDF5EF; }
.lf-fi.hang .lf-chip { box-shadow: 0 0 0 1px rgba(62,214,122,.6), 0 0 14px rgba(62,214,122,.35); }
.lf-chip { flex: none; font-size: 10px; font-weight: 700; letter-spacing: .05em; padding: 2px 6px; border-radius: 6px; background: rgba(255,255,255,.07); color: #EDF5EF; transition: box-shadow .5s; }
.lf-dir { flex: none; width: 9px; height: 9px; margin-top: 4px; } .lf-dir.bullish { fill: #3ED67A; } .lf-dir.bearish { fill: #E8A0A8; }
.lf-lane { position: absolute; z-index: 3; display: flex; flex-direction: column; }
.lf-lane h2 { height: 18px; line-height: 18px; white-space: nowrap; margin-top: 0; font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; margin-bottom: 12px; }
.lf-cards { display: flex; flex-direction: column; gap: 8px; }
.lf-wc, .lf-tc { position: relative; height: 62px; background: rgba(16,31,21,.82); border: 1px solid #1C3324; border-radius: 14px; transition: opacity .6s, box-shadow .6s, border-color .6s; }
.portrait .lf-wc, .portrait .lf-tc { height: 50px; border-radius: 12px; }
.lf-wc { display: flex; align-items: center; gap: 10px; padding: 0 12px; }
.lf-wc.pinned { border-color: rgba(62,214,122,.28); }
.lf-wc.incoming, .lf-tc.incoming { opacity: .2; }
.lf-wc.hit { box-shadow: 0 0 0 1px rgba(62,214,122,.65), 0 0 22px rgba(31,166,78,.35); animation: lfhit 1.1s cubic-bezier(.2,.8,.2,1); }
.lf-ring { width: 30px; height: 30px; flex: none; transform: rotate(-90deg); }
.lf-ring .bg { fill: none; stroke: rgba(255,255,255,.08); stroke-width: 2.5; }
.lf-ring .fg { fill: none; stroke: rgba(237,245,239,.75); stroke-width: 2.5; stroke-linecap: round; transition: stroke-dashoffset 1s; }
.lf-wc.order .lf-ring .fg, .lf-wc.confirmed .lf-ring .fg { stroke: #3ED67A; }
.lf-wc-id { min-width: 0; flex: 1; line-height: 1.2; }
.lf-wc-id b { font-size: 14px; }
.lf-wc-id .muted { font-size: 11px; }
.lf-sd { display: inline-flex; gap: 3px; margin-left: 6px; vertical-align: 1px; } .lf-sd i { width: 6px; height: 6px; border-radius: 99px; box-shadow: 0 0 0 1px rgba(0,0,0,.4); }
.lf-tf { margin-left: 6px; font-size: 9px; font-weight: 700; letter-spacing: .06em; padding: 1px 4px; border-radius: 4px; background: rgba(255,255,255,.06); color: #8FA396; vertical-align: 2px; }
.lf-ok { display: inline; width: 12px; height: 12px; margin-left: 4px; fill: none; stroke: #3ED67A; stroke-width: 2; vertical-align: -1px; }
.lf-wc-spark { width: 96px; height: 28px; flex: none; }
.lf-wc-spark path { fill: none; stroke: rgba(237,245,239,.6); stroke-width: 1.3; vector-effect: non-scaling-stroke; }
.lf-wc-spark .lvl { stroke: rgba(62,214,122,.45); stroke-dasharray: 3 3; stroke-width: 1; vector-effect: non-scaling-stroke; }
.lf-tc { padding: 9px 12px 8px; font-size: 13px; box-shadow: inset 3px 0 0 #2A4632; }
.lf-tc.up { box-shadow: inset 3px 0 0 #168A3C; } .lf-tc.down { box-shadow: inset 3px 0 0 #D98990; }
.lf-tc .up { color: #3ED67A; } .lf-tc .down { color: #FDA4AF; }
.lf-spark { width: 100%; height: 22px; margin-top: 3px; }
.lf-spark path { fill: none; stroke: rgba(237,245,239,.55); stroke-width: 1.4; vector-effect: non-scaling-stroke; }
.lf-tc.up .lf-spark path { stroke: #3ED67A; } .lf-tc.down .lf-spark path { stroke: #D98990; }
.lf-hp { margin-top: 2px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.08); overflow: hidden; }
.lf-hp i { display: block; height: 100%; background: rgba(237,245,239,.5); }
.lf-slot { height: 62px; border: 1px dashed rgba(28,51,36,.95); border-radius: 14px; transition: box-shadow .6s, border-color .6s; }
.portrait .lf-slot { height: 50px; }
.lf-slot.glow { border-color: rgba(62,214,122,.6); box-shadow: 0 0 18px rgba(31,166,78,.3); }
.lf-dots { display: flex; gap: 5px; justify-content: center; margin-top: 10px; }
.lf-dots button { width: 7px; height: 7px; border-radius: 50%; background: rgba(255,255,255,.15); transition: background .6s; padding: 0; }
.lf-dots button:hover { background: rgba(237,245,239,.45); }
.lf-dots button.on { background: rgba(237,245,239,.75); }
.lf-wc.hasdrop .lf-px { align-self: flex-end; margin-bottom: 6px; }
.lf-tc.hasdrop { padding-left: 34px; }
/* card news water: the svg's top edge sits exactly on the card's inner top edge */
:deep(.lf-nd) { position: absolute; top: 0; display: block; padding: 0; margin: 0; border: 0; background: none; line-height: 0; z-index: 4; cursor: pointer; }
.lf-wc :deep(.lf-nd) { right: 14px; } /* Potential buys: top right */
.lf-tc :deep(.lf-nd) { left: 0; }  /* trades: top left (mirrored: the drop forms near the left corner) */
.lf-tc :deep(.lf-nd svg) { transform: scaleX(-1); }
:deep(.lf-nd svg) { display: block; overflow: hidden; }
:deep(.lf-nd.bull .water) { filter: drop-shadow(0 0 .6px rgba(205,255,225,.9)) drop-shadow(0 .6px 1px rgba(47,191,104,.45)); }
:deep(.lf-nd.bear .water) { filter: drop-shadow(0 0 .6px rgba(255,215,222,.85)) drop-shadow(0 .6px 1px rgba(217,112,126,.4)); }
:deep(.lf-nd .hl) { fill: rgba(255,255,255,.8); }
:deep(.lf-nd .thl) { fill: rgba(255,255,255,.75); }
:deep(.lf-nd.bull .tear .body) { fill: rgba(47,191,104,.88); stroke: rgba(8,60,28,.9); stroke-width: .6; }
:deep(.lf-nd.bear .tear .body) { fill: rgba(217,112,126,.88); stroke: rgba(80,20,30,.9); stroke-width: .6; }
:deep(.lf-nd.bull svg) { filter: drop-shadow(0 1px 2px rgba(47,191,104,.4)); }
:deep(.lf-nd.bear svg) { filter: drop-shadow(0 1px 2px rgba(217,112,126,.35)); }
:deep(.lf-nd .tear.ripe .q) { animation: lfquiver .5s ease-in-out infinite; transform-box: view-box; transform-origin: 30px 0; }
.lf-foot { position: absolute; left: 0; right: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; z-index: 2; }
.lf-bar { position: relative; width: min(560px, 60vw); height: 8px; border-radius: 999px; background: #14261A; box-shadow: inset 0 1px 2px rgba(0,0,0,.4); overflow: hidden; }
.lf-bar .inv { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #0B5C28, #168A3C); transition: width 1.2s; }
.lf-bar .res { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(135deg, rgba(62,214,122,.35) 0 3px, transparent 3px 6px); transition: all 1.2s; }
.lf-bar .tick { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(7,17,10,.7); }
.lf-bar .cap { position: absolute; top: -2px; bottom: -2px; width: 2px; background: rgba(237,245,239,.35); }
.lf-say { font-size: 15px; color: #8FA396; letter-spacing: .01em; text-align: center; padding: 0 16px; }
.portrait .lf-say { font-size: 13px; }
.portrait .lf-enable { display: none; }
.portrait .lf-snd { right: -40px; }
.lf-enable { white-space: nowrap; font-size: 12px; padding: 4px 10px; border-radius: 999px; color: #3ED67A; background: rgba(62,214,122,.08); border: 1px solid rgba(62,214,122,.25); }
.lf-sndw { position: relative; }
.lf-fs.on { color: #3ED67A; }
.lf-snd { position: absolute; right: 0; top: 38px; z-index: 12; width: 250px; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 14px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 40px rgba(0,0,0,.5); font-size: 13px; }
.lf-snd input[type=range] { flex: 1; accent-color: #3ED67A; }
.lf-snd input[type=checkbox] { accent-color: #3ED67A; }
.lf-tb { font-size: 11px; padding: 3px 8px; border-radius: 8px; background: rgba(255,255,255,.05); color: #C9D6CD; } .lf-tb:hover { background: rgba(255,255,255,.1); }
.lf-pops { position: absolute; z-index: 8; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
.lf-pop { pointer-events: auto; position: relative; overflow: hidden; padding: 12px 14px 14px; border-radius: 14px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 44px rgba(0,0,0,.5); display: flex; flex-direction: column; gap: 8px; }
.lf-pop.win { border-color: rgba(62,214,122,.35); } .lf-pop.loss { border-color: rgba(253,164,175,.3); }
.lf-pk { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #8FA396; }
.lf-test { font-size: 10px; font-weight: 700; letter-spacing: .1em; padding: 1px 6px; border-radius: 5px; color: #FCD34D; background: rgba(245,158,11,.12); }
.lf-pg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.lf-pg div { display: flex; flex-direction: column; } .lf-pg span { font-size: 11px; color: #8FA396; }
.lf-pbar { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: rgba(62,214,122,.45); transform-origin: left; animation: lf-pbar linear forwards; }
@keyframes lf-pbar { to { transform: scaleX(0); } }
.lf-pmore { pointer-events: none; text-align: center; font-size: 12px; color: #8FA396; }
.lf-pop-enter-active, .lf-pop-leave-active { transition: transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s; }
.lf-pop-leave-active { pointer-events: none; }
.lf-pop-enter-from { transform: translateY(-14px) scale(.96); opacity: 0; } .lf-pop-leave-to { opacity: 0; transform: scale(.96); }
@media (prefers-reduced-motion: reduce) { .lf-pbar { animation: none; } .lf-pop-enter-active, .lf-pop-leave-active { transition: opacity .2s; } }
.lf-navw { position: relative; }
.lf-brand { cursor: pointer; }
.lf-caret { width: 12px; height: 12px; fill: none; stroke: #8FA396; stroke-width: 1.6; }
.lf-nav { position: absolute; left: 0; top: 40px; z-index: 12; min-width: 190px; display: flex; flex-direction: column; padding: 6px; border-radius: 12px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 40px rgba(0,0,0,.5); }
.lf-nav a, .lf-nav button { text-align: left; padding: 7px 10px; border-radius: 8px; font-size: 13px; color: #C9D6CD; } .lf-nav a:hover, .lf-nav button:hover { background: rgba(255,255,255,.06); color: #EDF5EF; }
.lf-hk { display: flex; align-items: baseline; gap: 8px; font-size: 14px; cursor: pointer; } .lf-hk small { font-size: 11px; }
.up { color: #3ED67A; } .down { color: #FDA4AF; }
.lf-kpi, .lf-sec { position: absolute; z-index: 3; display: flex; flex-direction: column; gap: 8px; }
.lf-kpi { cursor: pointer; }
.lf-kv { font-size: 34px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.05; }
.lf-kgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 14px; }
.lf-kgrid div { display: flex; flex-direction: column; } .lf-kgrid span { font-size: 11px; color: #8FA396; } .lf-kgrid b { font-size: 16px; font-weight: 600; }
.lf-bench { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 12px; color: #8FA396; } .lf-bench b { font-weight: 600; }
.lf-status { display: flex; gap: 7px; align-items: flex-start; font-size: 12px; color: #8FA396; line-height: 1.35; }
.lf-status i { width: 7px; height: 7px; margin-top: 4px; border-radius: 50%; background: #168A3C; flex: none; } .lf-status i.warn { background: #F59E0B; }
.lf-srow { display: grid; grid-template-columns: 92px 1fr 48px 52px; align-items: center; gap: 8px; font-size: 12px; }
.lf-sname { color: #C9D6CD; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lf-sval { text-align: right; font-size: 12px; }
.lf-sbar { position: relative; height: 8px; border-radius: 4px; background: rgba(255,255,255,.04); }
.lf-sbar::after { content: ''; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: rgba(255,255,255,.12); }
.lf-sbar i { position: absolute; top: 0; bottom: 0; border-radius: 4px; } .lf-sbar i.up { background: rgba(62,214,122,.65); } .lf-sbar i.down { background: rgba(232,160,168,.6); }
.lf-sbar.wk { height: 5px; } .lf-sbar.wk i.up { background: rgba(62,214,122,.4); } .lf-sbar.wk i.down { background: rgba(232,160,168,.38); }
.lf-sx { font-style: normal; font-size: 9.5px; font-weight: 600; letter-spacing: .03em; padding: 1px 6px; margin-left: 6px; border-radius: 5px; background: rgba(255,255,255,.05); color: #8FA396; vertical-align: 1px; white-space: nowrap; }
.lf-sx.up { color: #6EE7A0; background: rgba(62,214,122,.08); } .lf-sx.down { color: #F2B8BF; background: rgba(232,160,168,.08); }
.lf-fh span, .lf-fh i { display: inline !important; }
.lf-fh { font-size: 12px; color: #C9D6CD; margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .lf-fh b { color: #EDF5EF; }
.lf-fi.bullish, .lf-fi.bearish { padding-left: 8px; border-left: 2px solid; } .lf-fi.bullish { border-color: rgba(62,214,122,.6); } .lf-fi.bearish { border-color: rgba(232,160,168,.6); }
.lf-fi .lf-dir { width: 12px; height: 12px; margin-top: 2px; }
.lf-wc.sel, .lf-tc.sel { border-color: rgba(62,214,122,.55); box-shadow: 0 0 0 1px rgba(62,214,122,.25); background: #0C1810; }
.lf-join { position: absolute; left: 0; top: 0; z-index: 9; pointer-events: none; opacity: 0; transition: opacity .3s; overflow: visible; }
.lf-join.open { opacity: 1; }
.lf-join .fill { fill: #0C1810; filter: drop-shadow(0 24px 40px rgba(0,0,0,.5)); }
.lf-join .edge { fill: none; stroke: rgba(62,214,122,.6); stroke-width: 1; filter: drop-shadow(0 0 6px rgba(62,214,122,.35)); }
.lf-ex.joined, .lf-ex.joined.from-left, .lf-ex.joined.from-right { background: transparent; border-color: transparent; box-shadow: none; }
.lf-wc.sel.joined, .lf-tc.sel.joined { border-color: transparent; box-shadow: none; }
.lf-tc.sel.joined.up { box-shadow: inset 3px 0 0 #168A3C; } .lf-tc.sel.joined.down { box-shadow: inset 3px 0 0 #D98990; }
.lf-wc.sel.joined.join-left, .lf-tc.sel.joined.join-left { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.lf-wc.sel.joined.join-right, .lf-tc.sel.joined.join-right { border-top-left-radius: 0; border-bottom-left-radius: 0; }
.lf-ex.from-left, .lf-ex.from-right { border-color: rgba(62,214,122,.55); }
.lf-node.hit { color: #EDF5EF; text-shadow: 0 0 12px rgba(62,214,122,.9); }
.lf-ghost { pointer-events: none; box-shadow: 0 18px 40px rgba(0,0,0,.45), 0 0 0 1px rgba(62,214,122,.5); }
.lf-ex { transform-origin: left center; }
.lf-ex.from-right { transform-origin: right center; }
.lf-ex:not(.open).from-left { transform: translateX(-14px) scale(.98); } .lf-ex:not(.open).from-right { transform: translateX(14px) scale(.98); }
.lf-notch { position: absolute; width: 16px; height: 16px; background: #0C1810; border: 1px solid #1C3324; transform: rotate(45deg); }
.from-left .lf-notch { left: -9px; border-right: 0; border-top: 0; } .from-right .lf-notch { right: -9px; border-left: 0; border-bottom: 0; }
.lf-dash { position: absolute; inset: 0; z-index: 20; background: rgba(4,10,6,.72); display: flex; justify-content: center; padding: 64px 24px 24px; }
.lf-dash-in { width: min(1100px, 100%); max-height: 100%; overflow-y: auto; padding: 18px 22px; border-radius: 18px; background: #0B160F; border: 1px solid #1C3324; user-select: text; }
.portrait .lf-top { gap: 8px; padding: 0 10px; }
.portrait .lf-brand span, .portrait .lf-live, .portrait .lf-caret, .portrait .lf-hk small, .portrait .lf-mood { display: none; }
.portrait .lf-hk { font-size: 12px; gap: 5px; }
.portrait .lf-clock { font-size: 12px; }
.portrait .lf-tag { position: absolute; top: 60px; left: 10px; }
.portrait .lf-fs { width: 26px; }
.portrait .lf-top .pill { padding: 1px 6px; font-size: 10px; }
.portrait .lf-wc .lf-sx { display: none; }
.portrait .lf-wc.hasdrop .lf-px { margin-bottom: 3px; }
.lf-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; max-width: 100%; }
.lf-px { font-size: 13px; color: #EDF5EF; width: 62px; text-align: right; flex: none; }
.lf-wc, .lf-tc { cursor: pointer; }
.lf-fi { pointer-events: auto; cursor: pointer; }
.lf-ex { position: absolute; z-index: 9; will-change: transform; border-radius: 18px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 24px 70px rgba(0,0,0,.55); overflow: hidden; transition: left .45s cubic-bezier(.2,.8,.2,1), top .45s cubic-bezier(.2,.8,.2,1), width .45s cubic-bezier(.2,.8,.2,1), height .45s cubic-bezier(.2,.8,.2,1), opacity .3s, transform .3s; opacity: 0; user-select: text; }
.lf-ex.open { opacity: 1; }
.lf-ex-in { padding: 18px 22px; display: flex; flex-direction: column; gap: 12px; height: 100%; opacity: 0; transition: opacity .3s .15s; overflow: hidden; }
.lf-ex.open .lf-ex-in { opacity: 1; }
.lf-x { width: 32px; height: 32px; border-radius: 10px; color: #8FA396; } .lf-x:hover { background: rgba(255,255,255,.06); color: #EDF5EF; }
.lf-ex-head { font-size: 18px; line-height: 1.35; }
.lf-ex-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 18px; }
.portrait .lf-ex-grid { grid-template-columns: 1fr; }
.lf-big { width: 100%; height: 200px; background: rgba(255,255,255,.02); border-radius: 10px; }
.lf-big path { fill: none; stroke: rgba(237,245,239,.75); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.lf-big line { stroke-width: 1; stroke-dasharray: 4 4; vector-effect: non-scaling-stroke; }
.lf-big text { font-size: 11px; }
.lf-big .l-flag { stroke: rgba(62,214,122,.6); fill: rgba(62,214,122,.8); }
.lf-big .l-entry { stroke: rgba(237,245,239,.5); fill: rgba(237,245,239,.7); }
.lf-big .l-stop { stroke: rgba(232,160,168,.55); fill: rgba(232,160,168,.8); }
.lf-sc { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; padding: 3px 9px; border-radius: 999px; background: rgba(255,255,255,.05); }
.lf-sc i { width: 7px; height: 7px; border-radius: 50%; }
.lf-ex-side { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.lbl { font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: #8FA396; }
.lf-check li { display: flex; gap: 7px; align-items: flex-start; line-height: 1.35; margin: 3px 0; }
.lf-check svg { width: 14px; height: 14px; flex: none; margin-top: 2px; fill: none; stroke-width: 1.8; stroke-linecap: round; }
.lf-check .ok svg { stroke: #3ED67A; } .lf-check .no svg { stroke: #8FA396; } .lf-check .no { color: #8FA396; }
.up { color: #3ED67A; } .down { color: #FDA4AF; }
.lf-panel { position: absolute; z-index: 8; max-height: 420px; overflow: hidden; display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 16px; background: rgba(12,24,16,.97); border: 1px solid #1C3324; box-shadow: 0 20px 60px rgba(0,0,0,.5); user-select: text; }
.lf-pdir { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,.06); }
.lf-pdir.bull { color: #3ED67A; } .lf-pdir.bear { color: #F0A3AE; }
.lf-pchart { width: 100%; height: 60px; } .lf-pchart path { fill: none; stroke: rgba(237,245,239,.6); stroke-width: 1.4; vector-effect: non-scaling-stroke; }
.lf-plist { overflow: hidden; display: flex; flex-direction: column; gap: 8px; }
.lf-plist p { font-size: 13px; line-height: 1.35; margin-top: 2px; }
.muted { color: #8FA396; }
.pg-leave-active { transition: opacity .45s ease-in, transform .45s cubic-bezier(.55,0,1,.45); }
.pg-enter-active { transition: opacity .5s ease-out, transform .6s cubic-bezier(.2,.8,.25,1); }
.pg-leave-to { opacity: 0; transform: translateY(70px); } /* the page drops down out of view */
.pg-enter-from { opacity: 0; transform: translateY(-70px); } /* the next one slides in from the top */
.pl-enter-active, .pl-leave-active, .pr-enter-active, .pr-leave-active { transition: opacity .35s, transform .45s cubic-bezier(.2,.8,.2,1); }
.pl-enter-from, .pl-leave-to { opacity: 0; transform: translateX(-30px); } .pr-enter-from, .pr-leave-to { opacity: 0; transform: translateX(30px); }
.lfn-enter-active, .lfn-leave-active { transition: opacity .7s; } .lfn-enter-from, .lfn-leave-to { opacity: 0; }
@keyframes lfhit { 0% { transform: scale(1); } 25% { transform: scale(1.025); } 100% { transform: scale(1); } }
@keyframes lfpulse { 50% { opacity: .35; } }
@keyframes lfsway { 0%, 100% { transform: translateY(78%) rotate(-3deg); } 50% { transform: translateY(78%) rotate(3deg); } }
@keyframes lfquiver { 0%, 100% { transform: rotate(0); } 25% { transform: rotate(3.5deg); } 75% { transform: rotate(-3.5deg); } }
@keyframes lfshake { 0%, 100% { transform: translateY(78%) rotate(0); } 25% { transform: translateY(78%) rotate(var(--amp)); } 75% { transform: translateY(78%) rotate(calc(-1 * var(--amp))); } }
@keyframes lfarrive { 0% { transform: translateY(40%) scale(.2); } 70% { transform: translateY(85%) scale(1.15, .9); } 100% { transform: translateY(78%) scale(1); } }
@media (prefers-reduced-motion: reduce) { .lf-live i, .lf-wc.hit, :deep(.lf-nd), :deep(.lf-nd .q) { animation: none !important; } .pg-enter-active, .pg-leave-active { transition: opacity .4s; } }

/* ---------- game HUD polish (v5): glowing panel edges, chips, quest bar, vignette; restrained, green only ---------- */
.lf::after { content: ''; position: absolute; inset: 0; z-index: 1; pointer-events: none; background: radial-gradient(ellipse 85% 75% at 50% 55%, transparent 55%, rgba(0,6,2,.55) 100%); }
.lf-top { background: linear-gradient(180deg, rgba(10,26,16,.92), rgba(7,17,10,.75)); border-bottom: 1px solid rgba(62,214,122,.2); box-shadow: 0 1px 18px rgba(31,166,78,.12); }
.lf-hudchip { padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(62,214,122,.35); background: rgba(10,30,18,.7); box-shadow: 0 0 10px rgba(31,166,78,.18); color: #CFF5DC; }
.lf-lane h2 { display: inline-flex; align-items: center; gap: 6px; color: #CFE3D5; text-shadow: 0 0 10px rgba(62,214,122,.25); }
.lf-lane h2::after { content: ''; flex: 1; min-width: 40px; height: 1px; margin-left: 6px; background: linear-gradient(90deg, rgba(62,214,122,.45), transparent); }
.lf-wc, .lf-tc { background: linear-gradient(180deg, rgba(18,42,27,.9), rgba(9,23,14,.9)); border-color: rgba(62,214,122,.16); box-shadow: inset 0 1px 0 rgba(190,255,215,.06), 0 0 12px rgba(31,166,78,.06); }
.lf-wc.pinned { border-color: rgba(62,214,122,.4); box-shadow: inset 0 1px 0 rgba(190,255,215,.08), 0 0 16px rgba(31,166,78,.16); }
.lf-kpi, .lf-sec { padding: 12px 14px; border-radius: 14px; border: 1px solid rgba(62,214,122,.22); background: linear-gradient(180deg, rgba(12,32,20,.78), rgba(6,18,11,.72)); box-shadow: inset 0 1px 0 rgba(190,255,215,.07), 0 0 22px rgba(31,166,78,.1); overflow: hidden; }
.lf-kpi::before, .lf-sec::before, .lf-quest::before { content: ''; position: absolute; top: 0; left: -40%; width: 40%; height: 1px; background: linear-gradient(90deg, transparent, rgba(170,255,205,.7), transparent); animation: lfsweep 9s linear infinite; }
.lf-sec::before { animation-delay: -4.5s; }
@keyframes lfsweep { 0% { left: -40%; } 60%, 100% { left: 110%; } }
.lf-node { padding: 2px 8px; border-radius: 999px; background: rgba(5,16,9,.78); border: 1px solid rgba(62,214,122,.16); }
.lf-node.lit { border-color: rgba(62,214,122,.5); box-shadow: 0 0 12px rgba(31,166,78,.25); }
.lf-node .cnt.on { min-width: 16px; padding: 0 4px; border-radius: 999px; background: rgba(31,166,78,.9); color: #04120A; text-align: center; }
.lf-fi.hang { padding: 6px 10px; border-radius: 10px; background: rgba(8,24,14,.8); box-shadow: 0 0 0 1px rgba(62,214,122,.28), 0 0 18px rgba(31,166,78,.15); }
.lf-quest { position: relative; display: flex; align-items: center; gap: 12px; padding: 6px 16px 6px 8px; border-radius: 999px; border: 1px solid rgba(62,214,122,.28); background: rgba(8,22,13,.78); box-shadow: 0 0 18px rgba(31,166,78,.12); overflow: hidden; max-width: min(720px, 92vw); }
.lf-quest .q { position: relative; flex: none; width: 120px; height: 8px; border-radius: 999px; background: #14261A; overflow: hidden; }
.lf-quest .q i { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: linear-gradient(90deg, #168A3C, #6EE7A0); box-shadow: 0 0 10px rgba(62,214,122,.6); transition: width 1.2s; }
.lf-quest .lf-say { padding: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #CFE3D5; }
.portrait .lf-quest .q { width: 64px; }
.portrait .lf-node { padding: 1px 5px; gap: 3px; }
.portrait .lf-lane h2 { letter-spacing: .08em; }
.portrait .lf-tc .lf-sx { display: none; }
.portrait .lf-tc > .flex { gap: 6px; min-width: 0; }
.portrait .lf-lane h2::after { min-width: 0; }
.portrait .lf-quest .lf-say { font-size: 13px; }
@media (prefers-reduced-motion: reduce) { .lf-kpi::before, .lf-sec::before, .lf-quest::before { animation: none; display: none; } }
</style>
