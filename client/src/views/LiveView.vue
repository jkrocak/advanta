<template>
  <div ref="root" class="lf" :class="{ portrait, phone, idleUi, v9: lane9On, r10: lane9On && R10, r11: lane9On && R11, narrowlane: !portrait && laneW < 340, tablet: tabletFit }" :style="tabletStyle" @mousemove="poke" @touchstart.passive="poke" @pointerdown.capture="zPointerDown" @pointermove.capture="zPointerMove" @pointerup.capture="zPointerUp" @pointercancel.capture="zPointerUp" @click.capture="zClick" @click="closeEx(); navOpen = false; sndOpen = false">
    <header class="lf-top">
      <div class="lf-navw" @click.stop>
        <button class="lf-brand" title="Menu" @click="navOpen = !navOpen"><LquidMark class="h-6 w-6" /><span>lquid</span><svg viewBox="0 0 12 12" class="lf-caret"><path d="M3 4.5l3 3 3-3" /></svg></button>
        <nav v-if="navOpen" class="lf-nav">
          <button data-testid="menu-strategies" @click="openPanel('strategies'); navOpen = false">Strategies</button>
          <button data-testid="menu-market" @click="openPanel('market'); navOpen = false">Market</button>
          <RouterLink to="/crypto" data-testid="menu-crypto">Crypto</RouterLink>
        </nav>
      </div>
      <ViewSwitch class="lf-vs" />
      <span class="lf-live lf-hudchip"><i />Live</span>
      <span class="lf-bell lf-hudchip" :class="[bell.state, { soon: bell.soon, rang: !!bell.rang }]" :title="bell.title" data-testid="bell">
        <svg viewBox="0 0 20 20" class="lf-bring" aria-hidden="true"><circle cx="10" cy="10" r="8" class="tr" /><circle cx="10" cy="10" r="8" class="fg" :style="{ strokeDashoffset: (50.27 * (1 - (bell.rang ? 1 : bell.frac))).toFixed(2) }" /><path class="ic" d="M7.2 12.2h5.6l-.8-1.1V9a2 2 0 00-4 0v2.1zM9.2 13.3a.9.9 0 001.6 0" /></svg>
        <span class="lf-bl">{{ bell.rang === 'open' ? 'Opening bell' : bell.rang === 'close' ? 'Closing bell' : bell.state === 'open' ? 'Close in' : 'Bell in' }}</span><b v-if="!bell.rang" class="tabular-nums">{{ bell.left }}</b><i v-if="bell.ext && !bell.rang" class="lf-ext" :class="bell.ext" data-testid="bell-ext">{{ portrait ? EXT_SHORT[bell.ext] : EXT_LABEL[bell.ext] }}</i>
      </span>
      <button v-if="pf?.ready && tally.total" :key="tally.key" class="lf-tally lf-hudchip" :title="tally.title" data-testid="today-tally" @click.stop="openDash">
        <span class="lf-tl">{{ portrait ? '' : 'Today' }}</span>
        <span v-if="tally.bought" class="pip in"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg><b class="tabular-nums">{{ tally.bought }}</b></span>
        <span v-if="tally.sold" class="pip out"><svg viewBox="0 0 16 16"><path d="M4 12l8-8M6 4h6v6" /></svg><b class="tabular-nums">{{ tally.sold }}</b></span>
        <span v-if="tally.vetoed" class="pip veto"><svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg><b class="tabular-nums">{{ tally.vetoed }}</b></span>
        <span v-if="tally.cancelled" class="pip skip cancel"><svg viewBox="0 0 16 16"><path d="M5 11L11 5" /></svg><b class="tabular-nums">{{ tally.cancelled }}</b></span>
        <span v-if="tally.skipped" class="pip skip"><svg viewBox="0 0 16 16"><path d="M3 8h10" /></svg><b class="tabular-nums">{{ tally.skipped }}</b></span>
      </button>
      <button v-if="openQ.has" :key="openQ.key" class="lf-openq lf-hudchip" :title="openQ.title" data-testid="open-queue" @click.stop="openDash">
        <span class="lf-qstack" aria-hidden="true"><i v-for="(id, i) in openQ.tickets" :key="i" :style="{ background: sleeveColor(id), '--qi': i }" /></span>
        <b class="tabular-nums">{{ openQ.n }}</b><span v-if="!portrait" class="lf-ql">{{ openQ.label }}</span>
      </button>
      <button v-if="pf?.ready && race.has" :key="race.key" class="lf-race lf-hudchip" :class="{ leads: race.leads }" :title="race.title" data-testid="race" @click.stop="openDash">
        <svg viewBox="0 0 64 16" class="lf-rtrack" aria-hidden="true"><line x1="3" y1="10" x2="61" y2="10" class="ln" /><line x1="61" y1="5" x2="61" y2="13" class="fin" /><g v-for="r in race.runners" :key="r.key" class="rn" :class="{ me: r.self, lead: r.lead }" :style="{ transform: `translateX(${(3 + r.x * 0.58).toFixed(1)}px)` }"><circle cy="10" :r="r.self ? 3.4 : 2.4" /><text v-if="!r.self" y="4.6" text-anchor="middle">{{ r.short[0] }}</text></g></svg>
        <span class="lf-rt tabular-nums">{{ portrait ? (race.gapPp >= 0 ? '+' : '−') + Math.abs(race.gapPp).toFixed(1) : race.text }}</span>
      </button>
      <button v-if="pf?.ready && form.has" :key="form.key" class="lf-form lf-hudchip" :class="{ hot: form.hot }" :title="form.title" data-testid="form-guide" @click.stop="openDash">
        <span class="lf-fpips" aria-hidden="true"><i v-for="(x, i) in form.pips" :key="x.key" :class="[x.tone, { last: i === form.pips.length - 1 }]" /></span>
        <b class="tabular-nums">{{ form.text }}</b>
      </button>
      <span v-if="pf?.ready && p3.has" :key="p3.key" class="lf-p3 lf-hudchip" :title="p3.title" data-testid="p3">
        <svg viewBox="0 0 54 10" class="lf-p3bar" aria-hidden="true"><g v-for="(sg, i) in p3.segs" :key="sg.k" class="sg" :class="{ live: sg.live }"><rect :x="i * 18 + 0.5" y="3" width="17" height="4" rx="2" class="tr" /><rect v-if="sg.fill > 0" :x="i * 18 + 0.5" y="3" :width="(17 * sg.fill).toFixed(2)" height="4" rx="2" class="fl" /></g></svg>
        <span v-if="!portrait" class="lf-p3t tabular-nums">{{ p3.text }}</span>
        <span v-for="x in p3.pips" :key="x.symbol" class="lf-p3p" :class="x.tone"><i>{{ x.glyph }}</i>{{ x.short }}</span>
      </span>
      <span v-for="x in indices" :key="x.symbol" class="lf-idx" :title="x.missing ? `${x.label}: data unavailable right now` : `${x.label} (${x.symbol}) · ${x.extKind ? (EXT_KIND_LABEL[x.extKind] || 'extended session, info only') : 'change on the last daily close'}${x.asOf ? ' ' + x.asOf : ''}`">{{ x.label === 'Nasdaq-100' ? 'Nasdaq' : x.label }} <b class="tabular-nums" :class="tone(x.change)">{{ x.change == null ? '—' : pct(x.change, 2, true) }}</b></span>
      <span v-if="preview" class="lf-tag">{{ portrait ? 'Preview' : 'Preview motion · real data' }}</span>
      <div v-if="pf?.ready" class="lf-hk ml-auto" data-testid="header-kpis" @click.stop="openDash">
        <span class="tabular-nums"><b>{{ usd0(pf.equity) }}</b></span>
        <span v-if="pf.today" class="tabular-nums" :class="tone(pf.today.change)">{{ signedUsd(pf.today.change) }} <small>({{ pct(pf.today.changePct, 2, true) }})</small></span>
        <span v-if="!portrait" class="muted">today</span>
      </div>
      <span class="lf-clock tabular-nums" :class="{ 'ml-auto': !pf?.ready }">{{ clock }}</span>
      <span class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30">PAPER</span>
      <button v-if="!snd.chosen" class="lf-enable" @click.stop="soundSet(true)">Enable sound</button>
      <button class="lf-fs" :class="{ on: liquidityOn }" :aria-pressed="liquidityOn" :title="`Liquidity map ${liquidityOn ? 'on' : 'off'}: estimated from price and volume, not live Level 2 order-book depth`" aria-label="Liquidity map on or off" data-testid="liquidity-toggle" @click.stop="toggleLiquidity"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 5.5h14" stroke-dasharray="2 2.2" /><path d="M3 10h14" /><path d="M3 14.5h14" stroke-dasharray="2 2.2" /></svg></button>
      <button class="lf-fs lf-help" title="How to read the floor" aria-label="How to read the floor" data-testid="floor-help" @click.stop="helpOpen = true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="10" cy="10" r="7.5" /><path d="M7.9 7.6a2.2 2.2 0 1 1 3.1 2c-.7.3-1 .8-1 1.5v.4" /><circle cx="10" cy="14.2" r=".4" fill="currentColor" /></svg></button>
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
      <button v-if="touchUi" class="lf-fs" title="Find a stock" aria-label="Find a stock by ticker or company name" data-testid="stock-search-btn" @click.stop="search?.openWith('')"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5" /><path d="M12.3 12.3l4.2 4.2" /></svg></button>
      <button class="lf-fs" title="Settings and pages" @click.stop="navOpen = !navOpen"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="2.6" /><path d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.6 1.6M13.7 13.7l1.6 1.6M4.7 15.3l1.6-1.6M13.7 6.3l1.6-1.6" /></svg></button>
      <button class="lf-fs" :title="fs ? 'Exit full screen' : 'Full screen'" @click.stop="toggleFs">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path v-if="!fs" d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /><path v-else d="M7 3v4H3M17 7h-4V3M13 17v-4h4M3 13h4v4" /></svg>
      </button>
    </header>

    <!-- compact BTC holdings chip: live sum, always shown (any view mode); tap goes to /crypto; never added to paper equity -->
    <BtcOwnedBar :btc="btcOwned" />

    <!-- the trading floor: desks (one per strategy, in rows), market wall -->
    <TradingFloor ref="floor" :detail="wallDetailOn" :feed="tickFeed" @pick="onPick" :style="roomStyle" :desks="floorDesks" :scan="scan" :wall="wallData" :reduced="reduced" :flat="floorFlat" :swipe="phone" :inset="portrait ? 1 : (W - 2 * (PAD() + laneW + 6)) / W" :charts="deskCharts" :meta="stockMeta" :by-symbol="sec?.bySymbol" :desk-pnl="floorPnl" :desk-health="floorHealth" :boards="floorBoards" @sides="(v: any) => (sides9 = v)" @need="(v: string[]) => v.forEach(loadCandles)" @fallback="(v: boolean) => (glFailed = v)" @portfolio="openDash" @stock="openStock" @desk="onDesk" @ai="openBreakdown">
      <template #wall>
        <Transition name="wdf">
          <WallDetail v-if="wd && wdData" :d="wdData" :news-open="newsOpen" @news="openNews" @close="closeWd" @full="openPanel('market', { sym: wdData.symbol })" />
        </Transition>
      </template>
    </TradingFloor>

    <!-- LEFT: potential buys -->
    <section class="lf-lane" :class="{ quiet, 'cv-on': curveOn }" :style="laneStyle('wait')" data-cf="lane" data-cf-kind="lane" data-testid="live-waiting" @pointerenter="(e: PointerEvent) => e.pointerType === 'mouse' && (hold.wait = true)" @pointerleave="hold.wait = false" @touchstart.passive="touchHold('wait')" @pointerdown="laneSwOn && sw.wait.down($event)" @pointermove="sw.wait.move($event)" @pointerup="sw.wait.up($event)" @pointercancel="sw.wait.up($event)" @click.capture="sw.wait.guard($event)" @wheel="laneWheel('wait', $event)">
      <h2 data-cv>Potential buys <span class="muted">{{ waitCards.length || '' }}</span><svg v-if="lane9On" class="lf-tgt" viewBox="-1.55 -1.55 3.1 3.1" fill="none" stroke="#8FD3FF" stroke-width=".16" aria-hidden="true" data-testid="pb-target"><circle r="1" /><circle r=".52" /><path d="M1.05 0H1.38M-1.05 0H-1.38M0 1.05V1.38M0-1.05V-1.38" /></svg></h2>
      <Transition :name="curveOn ? 'pgc' : lane10 ? 'pgx' : 'pg'" :mode="lane10 ? undefined : 'out-in'">
        <div :key="phone ? 'all' : wPage.page" ref="wTrack" class="lf-cards" :class="{ swipe: phone }" @scroll.passive="onSwipe">
          <div v-for="(grp, gi) in wGroups" :key="gi" class="lf-grp">
          <LiveCard v-for="w in grp" :key="w.key" data-cv :data-key="w.key" :data-keys="w.keys.join(' ')" class="lf-wc" :class="[w.kind, { hit: anyIn(hits, w.keys), incoming: anyIn(incoming, w.keys), pinned: isPinnedW(w), sel: ex?.symbol === w.symbol || (wd?.from === 'wait' && wd.symbol === w.symbol), joined: ex?.symbol === w.symbol && !!exJoin && !ex.cardGone, ['join-' + ex?.side]: ex?.symbol === w.symbol, onwall: wallHi?.side === 'buy' && wallHi.symbol === w.symbol }]" :spark-d="portrait || lane10 ? '' : sparkD(w.spark, 100, 28)" :no-chart="!portrait && !lane10 && !hasSpark(w.spark)" :level="w.firstPrice && w.spark.length > 1 ? yOf(w.spark, w.firstPrice) : null" @click.stop="openEx({ kind: 'stock', symbol: w.symbol, side: 'left' }, $event)">
            <template v-if="lane10" #bg><CandleBg :bars="bandBars(w.symbol)" :levels="[{ v: w.firstPrice, k: 'seen' }]" /></template>
            <template #head>
              <b>{{ w.symbol }}</b><span class="lf-tf">{{ tfLabel(w.tf) }}</span><span v-if="w.strats.length > 1" class="lf-sd" :title="w.strats.map((x) => x.short).join(' · ')"><i v-for="x in w.strats" :key="x.id" :style="{ background: sleeveColor(x.id) }" /></span><i v-if="sectorOf(w.symbol)" class="lf-sx" :class="secTone(w.symbol)">{{ secShort(sectorOf(w.symbol)) }}</i><i v-if="earn.get(w.symbol)" class="lf-earn" :class="{ soon: earn.get(w.symbol)!.soon }" data-testid="earn-flag" :title="earn.get(w.symbol)!.title">{{ portrait ? earn.get(w.symbol)!.short : earn.get(w.symbol)!.label }}</i><i v-if="skepFor(skep, w.keys)" class="lf-skep" :class="[skepFor(skep, w.keys)!.verdict.toLowerCase(), { shadow: !skepFor(skep, w.keys)!.enforced }]" data-testid="skep-flag" :title="skepFor(skep, w.keys)!.title"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l4 1.6v3c0 2.5-1.8 4.1-4 4.9C3.8 9.7 2 8.1 2 5.6v-3z" /></svg>{{ portrait ? skepFor(skep, w.keys)!.short : skepFor(skep, w.keys)!.label }}</i><template v-if="PB_MARKS"><svg v-if="w.kind !== 'likely'" viewBox="0 0 16 16" class="lf-ok"><title>All conditions met</title><path d="M3.5 8.5l3 3 6-7" /></svg><span v-else-if="w.of" class="lf-met" :title="`${w.met} of ${w.of} conditions met`">{{ w.met }}/{{ w.of }}</span></template>
            </template>
            <template #sub><span v-if="R10" class="lf-name lf-sline"><i class="lf-sdot" :style="{ background: sleeveColor(w.strats[0]?.id || w.strategyId) }" /><b>{{ stratLabel(w) }}</b><span v-if="names[w.symbol]" class="co">· {{ names[w.symbol] }}</span></span><span v-else class="lf-name">{{ names[w.symbol] || stratLabel(w) }}<template v-if="names[w.symbol]"> · {{ stratLabel(w) }}</template></span></template>
            <template v-if="w.price" #main>{{ w.price.toFixed(2) }}</template>
            <template v-if="R10 && dayOf(w.spark) != null" #sec><span :class="dayOf(w.spark)! > 0.00005 ? 'up' : dayOf(w.spark)! < -0.00005 ? 'down' : ''">{{ dayOf(w.spark)! > 0.00005 ? '▲' : dayOf(w.spark)! < -0.00005 ? '▼' : '' }}{{ (Math.abs(dayOf(w.spark)!) * 100).toFixed(1) }}%</span></template>
          </LiveCard>
          </div>
        </div>
      </Transition>
      <div v-if="phone && wGroups.length > 1" class="lf-dots" data-cv><button v-for="k in wGroups.length" :key="k" :class="{ on: k - 1 === swipeIx }" :title="`Group ${k}`" @click.stop="swipeTo(k - 1)" /></div>
      <div v-else-if="!phone && wPage.pages > 1" class="lf-dots" data-cv><button v-for="k in wPage.pages" :key="k" :class="{ on: k - 1 === wPage.page }" :title="`Page ${k}`" @click.stop="jump('wait', k - 1)" /></div>
    </section>

    <!-- RIGHT: trades we are in -->
    <section class="lf-lane" :class="{ quiet, 'cv-on': curveOn }" :style="laneStyle('trades')" data-cf="lane" data-cf-kind="lane" data-testid="live-trades" @pointerenter="(e: PointerEvent) => e.pointerType === 'mouse' && (hold.trades = true)" @pointerleave="hold.trades = false" @touchstart.passive="touchHold('trades')" @pointerdown="laneSwOn && sw.trades.down($event)" @pointermove="sw.trades.move($event)" @pointerup="sw.trades.up($event)" @pointercancel="sw.trades.up($event)" @click.capture="sw.trades.guard($event)" @wheel="laneWheel('trades', $event)">
      <div class="lf-lhead">
        <h2 data-cv>In trades <span class="muted" data-testid="intrades-count">{{ tradeFilterOn(tradeView) ? `${shownTradeCards.length} of ${tradeCards.length}` : (tradeCards.length || '') }}</span></h2>
      <div class="lf-ttools" data-cv data-testid="intrades-tools" @click.stop @mousedown.stop>
        <label class="lf-ttool">
          <span class="lf-vh">Sort by</span>
          <select data-testid="intrades-sort" :value="tradeView.sort" @change="tradeView.sort = ($event.target as HTMLSelectElement).value as typeof tradeView.sort">
            <option value="pnl">P&amp;L $</option>
            <option value="pnlPct">P&amp;L %</option>
            <option value="symbol">Symbol</option>
            <option value="strategy">Strategy</option>
            <option value="age">Entry</option>
          </select>
        </label>
        <button type="button" class="lf-tdir" data-testid="intrades-dir" :title="tradeView.dir === 'desc' ? 'Descending' : 'Ascending'" :aria-label="tradeView.dir === 'desc' ? 'Sort descending' : 'Sort ascending'" @click="tradeView.dir = tradeView.dir === 'desc' ? 'asc' : 'desc'">{{ tradeView.dir === 'desc' ? '↓' : '↑' }}</button>
        <label class="lf-ttool">
          <span class="lf-vh">Filter by desk</span>
          <select data-testid="intrades-desk" :value="tradeView.strategy" @change="tradeView.strategy = ($event.target as HTMLSelectElement).value">
            <option value="">All desks</option>
            <option v-for="d in tradeDesks" :key="d.id" :value="d.id">{{ d.short }}</option>
          </select>
        </label>
        <label class="lf-ttool">
          <span class="lf-vh">Winners or losers</span>
          <select data-testid="intrades-side" :value="tradeView.side" @change="tradeView.side = ($event.target as HTMLSelectElement).value as typeof tradeView.side">
            <option value="all">All</option>
            <option value="winners">Wins</option>
            <option value="losers">Losses</option>
          </select>
        </label>
      </div>
      </div>
      <Transition :name="curveOn ? 'pgc' : lane10 ? 'pgx' : 'pg'" :mode="lane10 ? undefined : 'out-in'">
        <div :key="phone ? 'all' : tPage.page" class="lf-cards">
          <LiveCard v-for="t in (phone ? shownTradeCards : tPage.shown)" :key="t.key" data-cv :data-key="t.key" :data-keys="t.keys.join(' ')" class="lf-tc" :class="[t.pending ? 'pending' : '', { incoming: anyIn(incoming, t.keys), sel: ex?.symbol === t.symbol || (wd?.from === 'trades' && wd.symbol === t.symbol), joined: ex?.symbol === t.symbol && !!exJoin && !ex.cardGone, ['join-' + ex?.side]: ex?.symbol === t.symbol, onwall: wallHi?.side === 'trade' && wallHi.symbol === t.symbol }]" :spark-d="portrait || lane10 ? '' : sparkD([...(sparks[t.symbol] || []), t.price], 100, 28)" :no-chart="!portrait && !lane10 && !hasSpark([...(sparks[t.symbol] || []), t.price])" @click.stop="openEx({ kind: 'stock', symbol: t.symbol, side: 'right' }, $event)">
            <template v-if="lane10" #bg><CandleBg :bars="bandBars(t.symbol)" :levels="t.strats.length === 1 ? [{ v: t.entry, k: 'entry' }, { v: t.stop, k: 'stop' }, { v: t.target, k: 'target' }] : []" :entry-at="t.entryAt ?? null" /></template>
            <template #head>
              <b>{{ t.symbol }}</b><span v-if="t.strats.length > 1" class="lf-sd" :title="t.strats.map((x) => x.short).join(' · ')"><i v-for="x in t.strats" :key="x.id" :style="{ background: sleeveColor(x.id) }" /></span><i v-if="sectorOf(t.symbol)" class="lf-sx" :class="secTone(t.symbol)">{{ secShort(sectorOf(t.symbol)) }}</i><i v-if="earn.get(t.symbol)" class="lf-earn" :class="{ soon: earn.get(t.symbol)!.soon }" data-testid="earn-flag" :title="earn.get(t.symbol)!.title">{{ portrait ? earn.get(t.symbol)!.short : earn.get(t.symbol)!.label }}</i><i v-if="skepFor(skep, t.keys)" class="lf-skep" :class="[skepFor(skep, t.keys)!.verdict.toLowerCase(), { shadow: !skepFor(skep, t.keys)!.enforced }]" data-testid="skep-flag" :title="skepFor(skep, t.keys)!.title"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l4 1.6v3c0 2.5-1.8 4.1-4 4.9C3.8 9.7 2 8.1 2 5.6v-3z" /></svg>{{ portrait ? skepFor(skep, t.keys)!.short : skepFor(skep, t.keys)!.label }}</i><i v-if="hot?.key === t.key" class="lf-hot" data-testid="hot-flag" :title="hot!.title"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6.2 1c.4 1.7-.6 2.6-1.4 3.5C4 5.4 3.3 6.3 3.3 7.6 3.3 9.5 4.6 11 6 11s2.7-1.3 2.7-3.2c0-1-.4-1.8-.9-2.4-.1.8-.5 1.3-1 1.5.3-1.9-.1-4.3-.6-5.9z" /></svg><template v-if="!portrait">{{ hot!.label }}</template></i><span class="lf-tpx tabular-nums" :title="t.pending ? 'signal close' : 'last price'">{{ t.price.toFixed(2) }}</span>
            </template>
            <template #sub><span v-if="R10" class="lf-name lf-sline"><i class="lf-sdot" :style="{ background: sleeveColor(t.strats[0]?.id || t.strategyId) }" /><b>{{ stratLabel(t) }}</b><span v-if="names[t.symbol]" class="co">· {{ names[t.symbol] }}</span></span><span v-else class="lf-name">{{ names[t.symbol] ? names[t.symbol] + ' · ' : '' }}{{ stratLabel(t) }}</span></template>
            <template #main><span v-if="t.pending" class="muted" data-testid="trade-pending" :title="t.label">Pending</span><span v-else :class="tradeTone(t)">{{ pct(t.pnlPct, 1, true) }}</span></template>
            <template #sec><template v-if="t.pending">{{ t.strats.length ? fillWhen(t.strats[0].id) : 'at the open' }}</template><template v-else-if="t.pnl != null">{{ pnlUsd(t.pnl) }}<template v-if="R10 && t.strats.length === 1 && runway(t)"> · {{ fmtR(runway(t)!.r) }}</template></template></template>
            <template #foot><i v-if="t.strats.length === 1 && runway(t)" class="lf-rw" :class="[runway(t)!.tone, { tgt: runway(t)!.hasTarget }]" :style="{ '--p': runway(t)!.p, '--e': runway(t)!.e }" data-testid="runway" :title="runway(t)!.title"><b /></i></template>
          </LiveCard>
          <div v-for="k in emptySlots" :key="'slot' + k" :data-slot="k" data-cv class="lf-slot" :class="{ glow: slotGlow && k === 1 }" />
          <p v-if="!shownTradeCards.length && tradeCards.length" data-cv class="lf-tempty muted" data-testid="intrades-empty">No trades match.</p>
        </div>
      </Transition>
      <div v-if="!phone && tPage.pages > 1" class="lf-dots" data-cv><button v-for="k in tPage.pages" :key="k" :class="{ on: k - 1 === tPage.page }" :title="`Page ${k}`" @click.stop="jump('trades', k - 1)" /></div>
    </section>

    <!-- v10 test (Dec 11): the half ticker across the room in place of the desks: each strategy's open trades as monitors (best strategy first); the footer names the strategy passing the middle -->
    <section v-if="bandOn" class="lf-band" :style="bandStyle" data-testid="half-ticker">
      <i v-for="(g, i) in bandSegs" :key="'g' + i" class="lf-bseg" :style="g" />
      <div v-for="(it, i) in bandItems" :key="it.key" :ref="(el) => (bandEls[i] = el as HTMLElement)" class="lf-bcard" :class="{ gap: !it.t, sel: !!it.t && wd?.from === 'band' && wd.symbol === it.t.symbol }" :style="{ width: cardM * B3.k + 'px' }" @pointerenter="(e: PointerEvent) => e.pointerType === 'mouse' && (bandHover = true)" @pointerleave="bandHover = false" @pointerdown="bandSw.down" @pointermove="bandSw.move" @pointerup="bandSw.up" @pointercancel="bandSw.up" @click.capture="bandSw.guard" @wheel="bandWheel" @click.stop="it.t && bandPick(i, it.t.symbol, $event)">
        <BandCard v-if="it.t" :symbol="it.t.symbol" :name="names[it.t.symbol]" :strat="it.short" :color="it.color" tf="1D" :price="it.t.price" :entry="it.t.entry ?? null" :stop="it.t.stop ?? null" :target="it.t.target ?? null" :pnl-pct="it.t.pnlPct" :pnl="it.t.pnl ?? null" :day="bandDay(it.t.symbol)" :entry-at="it.t.entryAt ?? null" :bars="bandBars(it.t.symbol)" :spark="[...(sparks[it.t.symbol] || []), it.t.price]" />
      </div>
    </section>

    <!-- slim footer: how many potential buys meet every condition right now -->
    <!-- phones: the sheets one tap away (Dec 14; the strategy strip and the wall are not on the phone layout) -->
    <nav v-if="phone" class="lf-tabbar" aria-label="Open" data-testid="phone-bar" @click.stop>
      <button type="button" @click="openDash"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15l4-5 3 3 6-7" /><path d="M3 17h14" /></svg>Portfolio</button>
      <button type="button" data-testid="pbar-strategies" @click="openPanel('strategies')"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="3" rx="1" /><rect x="3" y="9" width="14" height="3" rx="1" /><rect x="3" y="14" width="9" height="3" rx="1" /></svg>Strategies</button>
      <button type="button" data-testid="pbar-market" @click="openPanel('market')"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16V9M8 16V5M12 16v-5M16 16V7" /></svg>Market</button>
    </nav>
    <footer class="lf-foot" :style="footStyle">
      <!-- v10: the strategy whose trades are passing the middle of the half ticker -->
      <div v-if="bandOn && bandNowDesk" class="lf-now lf-tap" :style="{ '--sc': bandNowDesk.color }" data-testid="band-now" role="button" tabindex="0" :title="`Open ${bandNowDesk.name}: how it works, its trades and its money`" @click.stop="openPanel('strategies', { s: bandNowDesk.id })" @keydown.enter.prevent="openPanel('strategies', { s: bandNowDesk.id })">
        <i class="bar" />
        <div class="who" :title="bandNowDesk.long || bandNowDesk.name"><span v-if="R11" class="lbl"><i />Strategy</span><b>{{ bandNowDesk.name }}</b><span v-if="bandNowDesk.long && bandNowDesk.long !== bandNowDesk.name" class="long">{{ bandNowDesk.long }}</span></div>
        <div v-if="!bandNowDesk.n" class="kv idle"><span>Open trades</span><b>No open trades</b></div>
        <template v-else>
        <div class="kv"><span>Open trades</span><b class="tabular-nums">{{ bandNowDesk.n }}<small v-if="bandNowDesk.n > 1"> · {{ bandNowDesk.up }} up</small></b></div>
        <div class="kv"><span>Open P&amp;L</span><b class="tabular-nums" :class="bandNowDesk.pnl > 0.005 ? 'up' : bandNowDesk.pnl < -0.005 ? 'down' : ''">{{ pnlUsd(bandNowDesk.pnl) }}</b></div>
        <div class="kv"><span>Return</span><b class="tabular-nums" :class="(bandNowDesk.pct ?? 0) > 0.0005 ? 'up' : (bandNowDesk.pct ?? 0) < -0.0005 ? 'down' : ''">{{ bandNowDesk.pct == null ? '—' : pct(bandNowDesk.pct, 1, true) }}</b></div>
        </template>
        <div v-if="R11" class="kv st" data-testid="band-now-status"><span>Status</span><b :class="bandNowDesk.n ? 'act' : 'idle'">{{ bandNowDesk.n ? 'Active' : 'Idle' }}</b></div>
        <div class="dots" :title="`Strategy ${bandNowDesk.ix + 1} of ${bandDesks.length}`"><i v-for="(d, k) in bandDesks" :key="d.id" :class="{ on: k === bandNowDesk.ix, idle: !d.n }" :style="{ background: d.color }" /></div>
      </div>
      <!-- quest bar: how many of the potential buys meet every condition right now -->
      <div v-else class="lf-quest" :title="`${readyStocks} of ${waitCards.length} stocks meet every condition`">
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
    <NewsView v-if="newsOpen && wd" :symbol="wd.symbol" :name="names[wd.symbol]" :rows="newsViewRows" @close="newsOpen = false" />
    <!-- LQ-12: find any watched stock; type anywhere on a computer, the search button on a tablet or phone -->
    <StockSearch ref="search" :stocks="searchList" :loading="watchedLoading" @open="loadWatched" @pick="pickSearch" />

    <svg v-if="ex && exJoin" class="lf-join" :class="{ open: ex.open }" :width="W" :height="H" aria-hidden="true">
      <path class="fill" :d="exJoin.fill" /><path class="edge" :d="exJoin.edge" />
    </svg>
    <div v-if="ex" class="lf-ex" :class="[{ open: ex.open, joined: !!exJoin }, 'from-' + ex.side]" :style="exStyle" @click.stop>
      <div class="lf-ex-in">
        <div class="flex items-center gap-3">
          <b class="text-2xl">{{ ex.symbol === 'MARKET' ? 'Market' : ex.symbol }}</b>
          <span v-if="nameOf(ex.symbol)" class="muted">{{ nameOf(ex.symbol) }}</span>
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
            <div v-if="exTrade && exTrade.pending" class="lbl">{{ exTrade.label }} · signal close {{ exTrade.price.toFixed(2) }}</div>
            <div v-else-if="exTrade" class="lbl">Entry {{ exTrade.entry.toFixed(2) }} · <span :class="exTrade.pnlPct >= 0 ? 'up' : 'down'">{{ pct(exTrade.pnlPct, 1, true) }}</span></div>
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
    <Transition name="lfload"><LoadingCandles v-if="!booted" :progress="bootShown" :step="bootStep" /></Transition>
    <Teleport to="body">
      <div v-if="panelOpen" class="lf-panelb" @click.self="closePanel">
        <div class="lf-panel" role="dialog" aria-modal="true" :aria-label="panelKind === 'market' ? 'Market' : 'Strategies'" data-testid="floor-panel">
          <MarketPanel v-if="panelKind === 'market'" @close="closePanel" />
          <StrategyView v-else panel @close="closePanel" />
        </div>
      </div>
    </Teleport>
    <Teleport to="body">
      <NewsBreakdownPanel v-if="bdOpen" :view="bdShown" :focus="bdFocus" :loading="bdLoading" :running="bdRunning" @close="bdOpen = false" @pick="pickBreakdown" @run="runBreakdown" />
    </Teleport>
    <Teleport to="body">
      <div v-if="helpOpen" class="lf-helpb" @click.self="helpOpen = false" @keydown.esc="helpOpen = false">
        <div class="lf-helpp" role="dialog" aria-modal="true" aria-label="How to read the floor" data-testid="floor-help-panel">
          <button type="button" class="lf-helpx" aria-label="Close" @click="helpOpen = false">✕</button>
          <PageGuide id="floor" force-open />
          <p class="mt-3 text-xs" style="color: #8FA396">Every strategy, with a drawing of what it looks for: <RouterLink to="/strategy" class="dx-link" @click="helpOpen = false">Strategies →</RouterLink> · every trade with its story: <RouterLink to="/trades" class="dx-link" @click="helpOpen = false">Trades →</RouterLink></p>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onBeforeUpdate, onMounted, onUpdated, reactive, ref, shallowRef, watch, defineAsyncComponent } from 'vue'
import { perfAdd, perfEvent, perfTime } from '../lib/live/perf'
import { swipe } from '../lib/live/swipe'
import { useRoute, useRouter } from 'vue-router'
import LquidMark from '../components/LquidMark.vue'
import ViewSwitch from '../components/layout/ViewSwitch.vue'
import PageGuide from '../components/ui/PageGuide.vue'
const StrategyView = defineAsyncComponent(() => import('./StrategyView.vue'))
const MarketPanel = defineAsyncComponent(() => import('./MarketPanel.vue'))
import { panelQuery, type PanelKind } from '../lib/floorPanels'
import BtcOwnedBar from '../components/live/BtcOwnedBar.vue'
import DashboardDetails from '../components/live/DashboardDetails.vue'
import LiveCard from '../components/live/LiveCard.vue'
import BandCard from '../components/live/BandCard.vue'
import CandleBg from '../components/live/CandleBg.vue'
import { liquidityOn, toggleLiquidity } from '../lib/liquidityPref'
import WallDetail, { type WallDetailData } from '../components/live/WallDetail.vue'
import NewsView, { type NewsRow } from '../components/live/NewsView.vue'
import NewsBreakdownPanel from '../components/live/NewsBreakdownPanel.vue'
import { breakdownRibbon, type BdView } from '../lib/floor/newsBreakdown'
import StockSearch from '../components/live/StockSearch.vue'
import { startsSearch, type SearchStock } from '../lib/live/search'
import { strategyCode } from '../lib/floor/strategyCode'
import { lquidApi } from '../api'
import api from '../api/axios'
import { pct } from '../format'
import { sleeveColor } from '../lib/sleeves'
import TradingFloor, { type WallData } from '../components/live/TradingFloor.vue'
import LoadingCandles from '../components/live/LoadingCandles.vue'
import { applyDeskPanels, deriveDesks, floorDeskId, mergeDeskFamilies, scanInfo } from '../lib/floor/desks'
import { deskBoards } from '../lib/floor/board'
import { room9, room10, room11 } from '../lib/floor/room'
import { edgeAlpha, edgeMask, maskCss, middleOf, pathTable, poseAt } from '../lib/floor/stripPath'
import { curvePass, curveReset, kAt, onCurveFrame, setCurveFrames, unrollSize, type Unroll } from '../lib/floor/curve'
import { quadMatrix3d } from '../lib/floor/homography'
import { deskHealth, deskPnl } from '../lib/floor/deskTone'
import { RotationGate, QUIET_MS } from '../lib/live/rotation'
import { WallRotation, WALL_DEFAULTS, WALL_FAST, WALL_TF_MS, wallSub, type WallItem } from '../lib/floor/wall'
import { weekly, monthly, pfPeriods } from '../lib/floor/wallPanels'
import { buildBaro, type Baro } from '../lib/live/baro'
import type { FeedEvent } from '../lib/floor/ticker'
import { newsGaps, type NewsSource, type WideStory } from '../lib/floor/newsRibbon'
import { Drips, type Cue } from '../lib/live/sound'
import { earnMap } from '../lib/live/earn'
import { skepFor, skepMap } from '../lib/live/skep'
import { runway } from '../lib/live/runway'
import { hotHand } from '../lib/live/hot'
import { tradeAlerts, heldLabel, sortTradeCards, sortWaitCards, tradeCards as mergeTrades, arrangeTradeCards, parseTradeView, tradeFilterOn, TRADE_VIEW_DEFAULTS, type Alert } from '../lib/live/model'
import { bellOf, EXT_LABEL } from '../lib/live/bell'
import { tallyOf } from '../lib/live/tally'
import { raceOf } from '../lib/live/race'
import { formOf } from '../lib/live/form'
import { p3Of, type SessionSummary } from '../lib/live/p3'
import { openQueueOf, fillWhen } from '../lib/live/queue'
import { capLine } from '../lib/live/caps'
const EXT_SHORT = { overnight: 'ON', pre: 'PRE', after: 'AH', pause: 'PAUSE' } as const
import { added, bySymbol, closedLine, closeness, cycleOf, deriveEvents, deriveTrades, deriveWaiting, moveOf, newsDrops, pageOf, withoutPending, type Headline, type TradeItem, type WaitItem } from '../lib/live/model'

/** Easy knobs. */
const BARO_ON = true // market wall: the barometer card once per pass (VIX, crypto Fear & Greed, S&P, Nasdaq, 10y, BTC; from the market journal, display only). false turns it off
const PB_MARKS = false // Potential Buys cards: the green check / met-of count (e.g. 2/3) after the sector; Jeremy: off (true brings them back)
const PAGE_RESUME_MS = 30_000 // after a page dot is clicked, auto-rotation resumes this long after the last click
const route = useRoute()
const router = useRouter()
const preview = route.query.preview === '1'
const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const root = ref<HTMLElement>()
const prov = shallowRef<any>(null)
const pf = shallowRef<any>(null)
// "Today" scorechip (header): the latest session's paper buys / sells / vetoes / cancels / skips with reasons on hover; display only
const tallyBase = computed(() => tallyOf(pf.value?.events, pf.value?.session ? new Date(pf.value.session + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'Today'))
// hover also says how often the caps bound this week (open risk, sleeve full), display only
// Race chip (header): paper return since the start vs the S&P 500 and Nasdaq-100 closes, three runners on a track; display only
const race = computed(() => raceOf(pf.value))
// Form guide chip (header): last five closed paper trades as win/loss pips, newest right, won-lost count; display only
const form = computed(() => formOf(pf.value))
const tally = computed(() => { const t = tallyBase.value; const c = capLine(pf.value?.capBinds); return c.has ? { ...t, title: `${t.title}\n\n${c.title}` } : t })
const status = shallowRef<any>(null)
const newsRows = shallowRef<Headline[]>([])
const baro = shallowRef<Baro | null>(null) // market barometer (journal, record only)
const marketRows = shallowRef<Headline[]>([])
// LQ-15: market-wide news for the ribbon (government, economy, company moves) and which news sources are down; the last answer is kept on an error
const wideNews = shallowRef<WideStory[]>([])
/* LQ-16: the AI read of the news (display only): the latest on the ribbon, any earlier one in the panel */
const breakdown = shallowRef<BdView | null>(null)
const bdOpen = ref(false), bdFocus = ref<string | null>(null), bdLoading = ref(false), bdRunning = ref(false)
const bdPicked = shallowRef<BdView | null>(null) // an earlier read picked in the panel
const bdShown = computed(() => bdPicked.value ?? breakdown.value)
const bdParams = () => ({ held: trades.value.map((t) => t.symbol).join(','), watched: waiting.value.map((w) => w.symbol).join(',') })
async function loadBreakdown() {
  try { breakdown.value = (await api.get('/lquid/news/breakdown', { params: bdParams() })).data } catch { /* keeps the last read */ }
}
function openBreakdown(theme: string | null) {
  bdPicked.value = null; bdFocus.value = theme; bdOpen.value = true
  if (!breakdown.value) { bdLoading.value = true; loadBreakdown().finally(() => (bdLoading.value = false)) }
}
async function pickBreakdown(id: string) {
  bdFocus.value = null
  if (id === breakdown.value?.breakdown?.id) { bdPicked.value = null; return }
  bdLoading.value = true
  try { bdPicked.value = (await api.get('/lquid/news/breakdown', { params: { ...bdParams(), id } })).data } catch { /* stays on the one shown */ } finally { bdLoading.value = false }
}
async function runBreakdown() {
  bdRunning.value = true
  try { await api.post('/lquid/news/breakdown/run'); await loadBreakdown() } catch { /* the panel keeps its empty state */ } finally { bdRunning.value = false }
}
const newsSources = shallowRef<NewsSource[] | null>(null)
const newsFail = ref({ market: false, stocks: false })
const W = ref(1920), H = ref(1080)
const now = ref(Date.now())
// earnings flag on cards (display only): stocks reporting within a week, from the stored Nasdaq calendar; rechecked each minute
const earnMin = computed(() => Math.floor(now.value / 60000))
/** A 15 s clock for the desks, scan and news lists (their thresholds are minutes): the 250 ms clock re-derived them 4 times a second and stole frames from the floor. */
const now15 = computed(() => Math.floor(now.value / 15000) * 15000)
// Power of Three chip (header): today's session_model read (Asia / London / New York) from GET /lquid/session; display only
const sessionDay = shallowRef<SessionSummary | null>(null)
const p3 = computed(() => p3Of(sessionDay.value, earnMin.value * 60000))
const earn = computed(() => (earnMin.value, earnMap(pf.value?.earningsAhead, Date.now())))
// skeptic badge on pending buys (display only): the stored queue verdict, VETO / REDUCE only; dashed while in shadow
const skep = computed(() => { const m = new Map<string, string>((pf.value?.sleeves || []).map((x: any) => [x.id, x.short])); return skepMap(pf.value?.pending, (id) => m.get(id) ?? id) })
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
const floor = ref<InstanceType<typeof TradingFloor> | null>(null)

/** t2925u: tablets (touch screens whose shorter side is at least 600 px, portrait and landscape) get the full desktop
 *  v9 floor, laid out at 1920x1080 and scaled to fit (letterboxed). Phones (shorter side under 600) keep the mobile layout. */
const vp = reactive({ w: typeof window === 'undefined' ? 1920 : window.innerWidth, h: typeof window === 'undefined' ? 1080 : window.innerHeight })
/*  Dec 11: any touch screen (also an iPad with a trackpad, which reports a fine pointer) whose shorter side is at least
 *  600 px gets the 3D desktop floor (iPad mini, Android tablets); phones (shorter side under 600) keep the mobile layout. */
const coarse = typeof window !== 'undefined' && ((!!window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches) || (navigator.maxTouchPoints ?? 0) > 1)
const tabletFit = computed(() => V9 && coarse && Math.min(vp.w, vp.h) >= 600)
const tabletStyle = computed(() => {
  if (!tabletFit.value) return undefined
  const k = Math.min(vp.w / 1920, vp.h / 1080)
  return { width: '1920px', height: '1080px', inset: 'auto', left: `${(vp.w - 1920 * k) / 2}px`, top: `${(vp.h - 1080 * k) / 2}px`, transform: `scale(${k})`, transformOrigin: '0 0' }
})
const portrait = computed(() => !tabletFit.value && H.value > W.value * 1.1)
/** Phone (narrow portrait): one page that scrolls vertically; strategies and Potential buys swipe side to side. Tablets keep the fitted layout. */
const phone = computed(() => portrait.value && W.value < 600)
const PHONE_GROUP = 3
const wTrack = ref<HTMLElement | null>(null)
const swipeIx = ref(0)
function onSwipe() { const el = wTrack.value; if (phone.value && el) swipeIx.value = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)) }
function swipeTo(i: number) { const el = wTrack.value; if (el) el.scrollTo({ left: i * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' }) }
const trades = computed<TradeItem[]>(() => deriveTrades(pf.value))
// In Trades panel: real open positions only (the random controls are the strategies' counterpart metric, not trades). Live pending buys for the next open belong on Potential Buys.
const openTrades = computed(() => trades.value.filter((t) => !t.pending))
// Header chip: daily orders waiting for the morning open fill (display only, lib/live/queue.ts).
const openQ = computed(() => openQueueOf(trades.value))
const waiting = computed<WaitItem[]>(() => withoutPending(deriveWaiting(prov.value, pf.value), openTrades.value))
// cards: one per stock (a stock under several strategies shows a dot per strategy, closest first)
const waitCards = computed(() => sortWaitCards(bySymbol(waiting.value, (w) => ({ id: w.strategyId, short: w.short, kind: w.kind, met: w.met, of: w.of, tf: w.tf }))))
const tradeCards = computed(() => sortTradeCards(mergeTrades(openTrades.value, (t) => ({ id: t.strategyId, short: t.short, kind: 'open', met: 1, of: 1, tf: '' }))))
/** Hot hand flame (display only): the open trade furthest along its R runway, from +0.5R (lib/live/hot.ts) */
const hot = computed(() => hotHand(tradeCards.value as any))
// display-only: sort/filter the In Trades list; desks and bubbles keep using tradeCards (the full list)
const LS_TRADES = 'lquid.live.intrades'
function readTradeView() {
  try { return parseTradeView(JSON.parse(localStorage.getItem(LS_TRADES) || 'null')) } catch { return { ...TRADE_VIEW_DEFAULTS } }
}
const tradeView = reactive(readTradeView())
watch(tradeView, () => { try { localStorage.setItem(LS_TRADES, JSON.stringify(tradeView)) } catch {} ; pages.trades = 0 }, { deep: true })
const shownTradeCards = computed(() => arrangeTradeCards(tradeCards.value, tradeView))
const tradeDesks = computed(() => {
  const seen = new Map<string, string>()
  for (const c of tradeCards.value) for (const s of c.strats) if (!seen.has(s.id)) seen.set(s.id, s.short)
  return [...seen.entries()].map(([id, short]) => ({ id, short })).sort((a, b) => a.short.localeCompare(b.short, 'en'))
})
/** Signed whole-dollar P&L for the In-trades cards (cents under $10). */
const pnlUsd = (raw: number) => { const v = Math.abs(raw) < 10 ? Math.round(raw * 100) / 100 : Math.round(raw); return `${v > 0 ? '+' : v < 0 ? '\u2212' : ''}$${Math.abs(v) < 10 ? Math.abs(v).toFixed(2) : Math.round(Math.abs(v)).toLocaleString('en-US')}` }
/** In trades: the % is the only colour on the card; sign from the $ P&L when known (rounded, so no red on -$0.00), else the %. */
const tradeTone = (t: { pnl?: number | null; pnlPct: number }) => { const v = t.pnl != null ? Math.round(t.pnl * 100) / 100 : t.pnlPct; return v > 0 ? 'up' : v < 0 ? 'down' : '' }
const anyIn = (set: Set<string>, keys: string[]) => keys.some((k) => set.has(k))
const stratLabel = (c: { short: string; strats: { short: string }[] }) => (c.strats.length > 1 ? `${c.short} +${c.strats.length - 1}` : c.short)
/** v9 (dec9e floor, default; ?room=v5 = round 7b): 12 desks, one per strategy family, side lanes on the side-wall screens. */
const V9 = room9()
const R10 = room10()
/** v11 (Dec 21): the curved EXDAP floor: the v10 page on one curved LED wall; the strip follows the wall, the readout sits on the console desk */
const R11 = room11()
const desks = computed(() => applyDeskPanels(deriveDesks(prov.value, pf.value, now15.value, V9), waitCards.value, tradeCards.value, openTrades.value))
/** The desks the floor shows: v9 merges a strategy's versions into one desk (strategyCode family); else as derived. */
const floorDesks = computed(() => (V9 ? mergeDeskFamilies(desks.value) : desks.value))
const famOpen = () => (V9 ? (pf.value?.open || []).map((p: any) => (p?.strategyId ? { ...p, strategyId: floorDeskId(p.strategyId, floorDesks.value) } : p)) : pf.value?.open)
/** Dec 11: each desk's scoreboard (state, open P&L, won–lost, last action) for its monitor's rotation (v9). */
const floorBoards = computed(() => (V9 ? deskBoards(floorDesks.value, pf.value, (id) => floorDeskId(id, floorDesks.value)) : null))
const floorPnl = computed(() => (V9 ? deskPnl(famOpen()) : deskPnlMap.value))
const floorHealth = computed(() => (V9 ? deskHealth(famOpen()) : deskHealthMap.value))
const floorIds = (ids: string[]) => (V9 ? [...new Set(ids.map((id) => floorDeskId(id, floorDesks.value)))] : ids)
const deskPnlMap = computed(() => deskPnl(pf.value?.open)) // each strategy's open P&L, for the desks' resting red/green
const deskHealthMap = computed(() => deskHealth(pf.value?.open)) // v5: each strategy's net open P&L / its cost, for the desk underglow
const scan = computed(() => scanInfo(prov.value, now15.value))
const mood = computed(() => (status.value?.market ? { up: !!status.value.market.uptrend } : null))
const moves = computed(() => {
  const m: Record<string, number | null> = {}
  for (const w of waiting.value) m[w.symbol] = moveOf(w.spark)
  for (const t of trades.value) m[t.symbol] = moveOf([...(sparks[t.symbol] || []), t.price])
  return m
})
const news = computed(() => newsDrops(newsRows.value, moves.value, now15.value))

/* ---------- layout (auto-fits, never scrolls) ---------- */
const HDR = 52
const TILE_H = 48 // compact BTC bar sits under the header; crypto is display-only and is not added to pf.equity
const TOP = HDR + TILE_H
/** Every top-row piece (first card in each list, Portfolio, Sectors, the detail pop-out) starts on this one line. */
const LANE_PAD = 12, ROW = TOP + 10 + LANE_PAD + 30, HEAD = 30 + LANE_PAD
const riverH = computed(() => 0) // the river is gone (v3): bought cards slide across instead
const footH = computed(() => (portrait.value ? 62 : 72))
const stage = computed(() => ({ top: TOP, bottom: H.value - riverH.value - footH.value }))
const S = computed(() => Math.min(1.25, Math.max(0.55, Math.min(W.value / 1920, H.value / 1080) * (portrait.value ? 1.5 : 1))))
const laneW = computed(() => (portrait.value ? W.value * 0.45 : Math.min(372, Math.max(300, W.value * 0.185))))
const PAD = () => (portrait.value ? W.value * 0.03 : Math.max(10, W.value * 0.008))
/** v9: the side-wall screens' projected corners (from the floor, box px: bl, br, tr, tl); null = plain rails. */
const sides9 = shallowRef<NonNullable<import('../lib/floor/scene').Projected['sides']> | null>(null)
const LANE9 = R11
  ? { h: 520, aspect: 1.2, cols: 2, rows: 3, fit: 1.2 } // v11b (Dec 21): the backdrop's wing zones (trapezoids, about 1.2:1 on screen): 2x3 cards
  : R10
  ? { h: 560, aspect: 1.6, cols: 2, rows: 3, fit: 1.2 } // v10 (Dec 11 test): the side screens reach the ceiling; 2x3 bigger cards
  : { h: 360, aspect: 3.4, cols: 3, rows: 3, fit: 1.2 /* layout px per on-screen px of the wall screen's longer edge */ } // 3x3 cards per page on the side-wall screens (Dec 9)
const lane9On = computed(() => V9 && !portrait.value && !phone.value && !floorFlat.value && !!sides9.value)
function laneRect(which: 'wait' | 'trades') {
  if (lane9On.value) return { left: 0, top: 0, width: Math.round(LANE9.h * LANE9.aspect), height: LANE9.h }
  const w = W.value, st = stage.value, sh = st.bottom - st.top
  if (portrait.value) {
    const top = st.top + sh * 0.57, hgt = sh * 0.43
    return which === 'wait' ? { left: w * 0.03, top, width: laneW.value, height: hgt } : { left: w * 0.52, top, width: laneW.value, height: hgt }
  }
  // framed rails from below the header to the bottom; the first card sits on the shared top line (ROW)
  const top = ROW - HEAD, height = H.value - top - 12, pad = PAD()
  return which === 'wait' ? { left: pad, top, width: laneW.value, height } : { left: w - pad - laneW.value, top, width: laneW.value, height }
}
/** The room fills everything between the rails, from below the header to the bottom (the slim footer floats on it). */
/** The 3D room needs a reasonable view between the side panels; otherwise the compact strategy grid is used. */
const glFailed = ref(false) // no WebGL (or the context was lost): the floor shows its 2D grid between the panels
const floorFlat = computed(() => portrait.value || glFailed.value || W.value < 900 || W.value - 2 * (PAD() + laneW.value + 6) < 700)
const roomStyle = computed(() => {
  if (phone.value) return { position: 'relative', left: 'auto', top: 'auto', width: 'auto', height: 'auto', margin: '8px 3% 0' } as unknown as { left: string; top: string; width: string; height: string }
  if (portrait.value) { const st = stage.value, sh = st.bottom - st.top; return { left: W.value * 0.03 + 'px', top: TOP + 8 + 'px', width: W.value * 0.94 + 'px', height: sh * 0.57 - 14 + 'px' } }
  if (floorFlat.value) { const l = PAD() + laneW.value + 12; return { left: l + 'px', top: ROW - HEAD + 'px', width: W.value - 2 * l + 'px', height: stage.value.bottom - (ROW - HEAD) + 'px' } }
  return { left: '0px', top: TOP + 'px', width: W.value + 'px', height: H.value - TOP + 'px' } // the room runs behind the framed side panels
})
/**
 * v11c (Dec 21): the wings on the curved glass. Each lane is laid out unrolled (x = arc length, y = height) and every card,
 * heading, tool row and page dot is placed on the cylinder by curvePass (lib/floor/curve.ts); the lane's panel is a curved
 * frame. curveOn: the room has the fitted cylinder (manifest cyl).
 */
const curveCv = computed(() => (R11 && lane9On.value ? sides9.value?.cyl ?? null : null))
const curveOn = computed(() => !!curveCv.value)
function laneUnroll(k: 'wait' | 'trades'): Unroll | null {
  const c = curveCv.value
  if (!c) return null
  const z = c.zones[k === 'wait' ? 'wait' : 'trades']
  return { zone: z, k: kAt(c, (z.t0 + z.t1) / 2), R: c.R }
}
function laneCurveStyle(k: 'wait' | 'trades'): Record<string, string> | null {
  const u = laneUnroll(k)
  if (!u) return null
  const s = unrollSize(u)
  return { left: '0px', top: TOP + 'px', width: s.w + 'px', height: s.h + 'px', transform: 'none', '--u': (s.h / LANE9.h).toFixed(4) + 'px' }
}
let stopLaneCurve: (() => void) | null = null
let lanesCurved = false
onMounted(() => {
  stopLaneCurve = onCurveFrame(() => {
    const c = curveCv.value
    for (const k of ['wait', 'trades'] as const) {
      const el = root.value?.querySelector(`[data-testid=${k === 'wait' ? 'live-waiting' : 'live-trades'}]`) as HTMLElement | null, u = laneUnroll(k)
      if (!c && lanesCurved) curveReset(el)
      setCurveFrames(k, c && el && u ? curvePass(el, c, u, 0, 0, 12) : {})
    }
    lanesCurved = !!c
  })
})
onBeforeUnmount(() => { stopLaneCurve?.(); setCurveFrames('wait', {}); setCurveFrames('trades', {}) })
function lane9Style(k: 'wait' | 'trades'): Record<string, string> | null {
  if (curveOn.value) return laneCurveStyle(k)
  const q = sides9.value?.[k === 'wait' ? 'wait' : 'trades']
  if (!lane9On.value || !q || q.length !== 4) return null
  // The lane is laid out at (about) its on-screen size: Chrome rasterises a perspective-transformed layer at 1:1 layout
  // pixels and minifies it without mip-maps, so a 1224 px layout shrunk 2.6x came out grainy. u = layout px per design px.
  const len = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
  const u = Math.min(1.6, Math.max(0.3, Math.round(((Math.max(len(q[0], q[1]), len(q[3], q[2])) * LANE9.fit) / (LANE9.h * LANE9.aspect)) * 100) / 100))
  const w = Math.round(LANE9.h * LANE9.aspect * u), h = Math.round(LANE9.h * u), top = TOP, P = (i: number) => ({ x: q[i].x, y: q[i].y + top })
  const m = quadMatrix3d(w, h, [P(3), P(2), P(1), P(0)]) // box tl, tr, br, bl = quad tl, tr, br, bl
  return m ? { left: '0px', top: '0px', width: w + 'px', height: h + 'px', transformOrigin: '0 0', transform: m, '--u': u + 'px' } : null
}
const laneStyle = (k: 'wait' | 'trades'): Record<string, string> => { const s9 = lane9Style(k); if (s9) return s9; if (phone.value) return { position: 'relative', left: 'auto', top: 'auto', width: 'auto', height: 'auto', margin: '18px 3% 0' }; const r = laneRect(k); return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' } }
/**
 * v10 test: the half ticker's strategies (best open P&L first; a strategy with no open trades counts as 0) and their
 * trades in order. A strategy with no open trades gets an empty slot one card wide: the footer names it as it passes.
 */
type BandItem = { key: string; t: (typeof tradeCards.value)[number] | null; desk: string; short: string; color: string; first: boolean }
const bandDesks = computed(() => {
  if (!R10) return []
  const ds = floorDesks.value, by = new Map<string, (typeof tradeCards.value)[number][]>()
  for (const t of tradeCards.value) {
    if (t.pending) continue
    for (const id of new Set(t.strats.map((x) => floorDeskId(x.id, ds)))) { const a = by.get(id) ?? []; a.push(t); by.set(id, a) }
  }
  return ds.map((d) => {
    const ts = by.get(d.strategyId) ?? [], pnl = ts.reduce((s, t) => s + (t.pnl ?? 0), 0), cost = ts.reduce((s, t) => s + (t.cost ?? 0), 0)
    return { id: d.strategyId, name: d.name, long: d.long, color: sleeveColor(d.strategyId), ts: [...ts].sort((a, b) => (b.pnl ?? 0) - (a.pnl ?? 0)), n: ts.length, up: ts.filter((t) => t.pnlPct > 0).length, pnl, pct: cost > 0 ? pnl / cost : null as number | null }
  }).sort((a, b) => b.pnl - a.pnl || b.n - a.n || a.name.localeCompare(b.name, 'en'))
})
const bandItems = computed<BandItem[]>(() => bandDesks.value.some((d) => d.n) ? bandDesks.value.flatMap((d): BandItem[] => d.n ? d.ts.map((t, i) => ({ key: d.id + ':' + t.key, t, desk: d.id, short: d.name, color: d.color, first: i === 0 })) : [{ key: d.id + ':gap', t: null, desk: d.id, short: d.name, color: d.color, first: true }]) : [])
/** the strategy passing the middle of the band (set by the band's frame loop when it changes) */
const bandNow = ref('')
const bandNowDesk = computed(() => { const ix = bandDesks.value.findIndex((d) => d.id === bandNow.value); const i = ix >= 0 ? ix : 0, d = bandDesks.value[i]; return d ? { ...d, ix: i } : null })
const bandBars = (sym: string) => { const c = candles[sym]; return c && typeof c === 'object' ? (c.bars as any[]) : null }
const bandDay = (sym: string) => { const c = candles[sym]; return c && typeof c === 'object' && typeof c.change === 'number' ? c.change : null }
if (R10) onMounted(() => watch(() => [...bandItems.value.map((x) => x.t?.symbol ?? ''), ...(lane10.value ? [...wPage.value.shown.map((w) => w.symbol), ...tPage.value.shown.map((t) => t.symbol)] : [])].join(','), (v) => { for (const s of new Set(v.split(',').filter(Boolean))) loadCandles(s) }, { immediate: true }))
let laneTimer: ReturnType<typeof setInterval> | undefined, laneTimer2: ReturnType<typeof setTimeout> | undefined
function laneTurn(k: 'wait' | 'trades') { if (!lane10.value) return; turnPage(k) } // v10: the wall keeps its own sequence over the full lists (a page turn no longer restarts it)
if (R10) { onMounted(() => { laneTimer = setInterval(() => { laneTurn('wait'); laneTimer2 = setTimeout(() => laneTurn('trades'), LANE_PAGE_MS / 2) }, LANE_PAGE_MS) }); onBeforeUnmount(() => { clearInterval(laneTimer); clearTimeout(laneTimer2) }) }
/** the last day's move from a daily close series (the card's spark) */
const fmtR = (r: number) => `${r > 0.005 ? '+' : r < -0.005 ? '\u2212' : ''}${Math.abs(r).toFixed(1)}R`
const dayOf = (v: number[] | undefined) => { const a = (v || []).filter((x) => Number.isFinite(x)); return a.length > 1 && a[a.length - 2] ? a[a.length - 1] / a[a.length - 2] - 1 : null }
const bandOn = computed(() => R10 && lane9On.value && !!sides9.value?.arc)
/** v10 side lanes: candles behind the card text (replacing the small spark), own page timer */
const lane10 = computed(() => R10 && lane9On.value)
const LANE_PAGE_MS = 10_000 // v10: each lane turns a page every 10 s (In Trades 5 s after Potential Buys)
/**
 * The curved half ticker (CSS 3D, the room's own camera): the band is the near side of a cylinder whose axis stands
 * beyond the viewer, so it bulges toward the viewer like the ring's front and follows the old desk arc. 1 m = B3.k CSS px; the section's perspective is the camera's focal length and its
 * perspective origin the camera's principal point, so the band lands where the room's 3D band will. Cards slide right
 * to left at B3.speed m/s (about 5 s per card), pause under the pointer, and are moved by transform only (one rAF).
 */
const B3 = { k: 220, speed: 0.3, gap: 0.12, card: 1.6 } // k: CSS px per metre, high enough that a card is laid out larger than it shows (crisp text; the projection does not depend on k)
/** v11: the strip's plan path (the curved wall, around its corners); null on the v10 cylinder */
const stripTbl = computed(() => { const p = sides9.value?.arc?.path; return p && p.length > 1 ? pathTable(p) : null })
/** a card's width in metres: v10 1.6 m; v11 keeps the same card shape at the strip's own height */
const cardM = computed(() => { const a = sides9.value?.arc; return a?.path ? Math.round((a.fade ? 2.4 : 1.68) * (a.y1 - a.y0) * 100) / 100 : B3.card }) // v11b: wider, lower cards as in the mockup
const bandW = (_it: BandItem) => cardM.value
const bandEls: HTMLElement[] = []
const bandMasks = new WeakMap<HTMLElement, string>() // LQ-13: each card's edge mask as last written (written only on change)
const bandHover = ref(false)
const bandStyle = computed(() => { const a = sides9.value?.arc; if (!a) return {}; return { left: '0px', top: TOP + 'px', width: W.value + 'px', height: H.value - TOP + 'px', perspective: a.f + 'px', perspectiveOrigin: `${a.ox}px ${a.oy}px`, '--ox': a.ox + 'px', '--oy': a.oy + 'px', '--bh': (a.y1 - a.y0) * B3.k + 'px', fontSize: ((a.y1 - a.y0) * B3.k) / (a.fade ? 7.6 : 9) + 'px' } })
/** the band's dark housing: flat segments around the arc, a little behind the cards */
const bandSegs = computed(() => {
  const a = sides9.value?.arc
  if (!a || a.path) return [] // v11: the curved wall itself is the strip's housing (in the room plate)
  const n = 40, d = (a.a1 - a.a0) / n, R = (a.r - 0.03) * B3.k, w = 2 * R * Math.sin(d / 2) + 1.5, top = (a.eye - a.y1 - 0.06) * B3.k
  return Array.from({ length: n }, (_, i) => ({ width: w + 'px', height: (a.y1 - a.y0 + 0.12) * B3.k + 'px', transform: `${bandAxis(a)} rotateY(${a.a0 + d * (i + 0.5)}rad) translate3d(-50%, ${top}px, ${R}px)` }))
})
/** from the perspective origin to the eye (translateZ f), then out to the band's axis beyond the viewer */
const bandAxis = (a: { f: number; c: [number, number] }) => `translateZ(${a.f}px) translate3d(${a.c[0] * B3.k}px, 0px, ${a.c[1] * B3.k}px)`
let bandT = 0, bandLast = 0, bandRaf = 0, bandPosAt: number[] = [], bandLen = 1
/** Dec 12: a tapped Trade Rail card glides to the middle of the rail (shortest way round), then the rail holds there */
let bandGoal: { from: number; to: number; t0: number; out?: boolean } | null = null
const BAND_GLIDE_MS = 700
/** Dec 12: the rail follows a finger left and right; a flick glides on and slows; then it rotates as before (or stays, if a card is selected) */
let bandDrag: { t0: number; ppm: number } | null = null
let bandSelCheck = false // Dec 13: after a swipe settles, a selected card that left the view lets go (everything rotates again)
function bandPpm(): number {
  const mid = W.value / 2
  let best: DOMRect | null = null
  for (const el of bandEls) { if (!el || el.style.visibility !== 'visible' || el.classList.contains('gap')) continue; const r = el.getBoundingClientRect(); if (!best || Math.abs(r.x + r.width / 2 - mid) < Math.abs(best.x + best.width / 2 - mid)) best = r }
  return Math.max(20, (best?.width ?? 200) / cardM.value) // screen px per metre at the middle of the rail
}
const bandSw = swipe({
  axis: 'x',
  mouse: true, // Dec 14: on a desktop the mouse drags the rail too (a click still opens the stock)
  onStart: () => { bandGoal = null; bandDrag = { t0: bandT, ppm: bandPpm() } },
  onMove: (d) => { if (bandDrag) bandT = bandDrag.t0 - d / (bandDrag.ppm * B3.speed) },
  onEnd: (_d, v) => {
    const ppm = bandDrag?.ppm ?? bandPpm(); bandDrag = null
    const fling = Math.max(-2500, Math.min(2500, v * 450)) // px the flick carries on
    if (Math.abs(fling) > 8 && !reduced) bandGoal = { from: bandT, to: bandT - fling / (ppm * B3.speed), t0: performance.now(), out: true }
    bandSelCheck = wd.value?.from === 'band'
  },
})
/** Dec 14: a mouse wheel or a two-finger trackpad swipe over the rail moves it (sideways wins; else up/down) */
function bandWheel(e: WheelEvent) {
  const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
  if (!raw || e.ctrlKey) return // ctrl+wheel is the browser's zoom
  e.preventDefault()
  const px = raw * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? W.value : 1)
  bandGoal = null
  bandT += px / (bandPpm() * B3.speed)
  bandSelCheck = wd.value?.from === 'band'
}
function bandPick(i: number, symbol: string, e: MouseEvent) {
  bandHover.value = false // Dec 12: a tap ends the hover pause (a touch never "leaves"; the tap itself holds the rail while selected)
  const same = wd.value?.from === 'band' && wd.value.symbol === symbol
  openEx({ kind: 'stock', symbol, side: 'band' }, e)
  const a = sides9.value?.arc
  if (same || !a || bandPosAt[i] == null) return
  const tb = stripTbl.value
  const P = bandLen / B3.speed, want = (bandPosAt[i] - (tb ? middleOf(tb) : -a.a0 * a.r)) / B3.speed // the bandT that puts this card in the middle (v10: angle 0)
  let d = (((want - bandT) % P) + P) % P
  if (d > P / 2) d -= P
  if (reduced) { bandT += d; return }
  bandGoal = { from: bandT, to: bandT + d, t0: performance.now() }
}
function bandTick(now: number) {
  bandRaf = requestAnimationFrame(bandTick)
  const dt = bandLast ? Math.min(0.1, (now - bandLast) / 1000) : 0
  bandLast = now
  const a = sides9.value?.arc
  if (!a || !bandOn.value) return
  if (bandDrag) { /* the finger moves it */ }
  else if (bandGoal) { const q = Math.min(1, (now - bandGoal.t0) / BAND_GLIDE_MS), e = bandGoal.out ? 1 - (1 - q) ** 3 : q < 0.5 ? 2 * q * q : 1 - (-2 * q + 2) ** 2 / 2; bandT = bandGoal.from + (bandGoal.to - bandGoal.from) * e; if (q >= 1) bandGoal = null }
  else if (!bandHover.value && !reduced && wd.value?.from !== 'band') bandT += dt // user mode: a band tap holds the band until the detail closes
  const items = bandItems.value, pos: number[] = []
  let s = 0
  for (const it of items) { const w = bandW(it); pos.push(s + w / 2); s += w + B3.gap }
  const tb = stripTbl.value, span = tb ? tb.len : a.r * (a.a1 - a.a0)
  const L = Math.max(s, span + 2), R = a.r * B3.k, top = (a.eye - a.y1) * B3.k
  bandPosAt = pos; bandLen = L
  let mid = '', best = Infinity, selOut: boolean | null = null
  const selSym = bandSelCheck && !bandDrag && !bandGoal && wd.value?.from === 'band' ? wd.value.symbol : null
  items.forEach((it, i) => {
    const el = bandEls[i]
    if (!el) return
    const u = (((pos[i] - bandT * B3.speed) % L) + L) % L
    if (tb) { // v11: along the curved wall's plan; the card nearest straight ahead names the strategy
      // LQ-13: with soft ends a card runs on past each end of the glass (s below 0 or above the path's length) and its
      // edges fade: the part of the card inside a fade zone is see-through, so it slides in leading edge first on the
      // right and goes trailing edge last on the left (no whole-card fade). Without soft ends it stays on the path.
      const half = cardM.value / 2, f = a.fade, s = f && u > L - half ? u - L : u
      const off = f ? s >= tb.len + half : u < half || u > tb.len - half
      const p = poseAt(tb, s, !!f)
      const mask = off || !f ? null : edgeMask(p, cardM.value, f)
      const alpha = off ? 0 : f ? edgeAlpha(p, cardM.value, f) : 1 // the whole card on the glass: names the strategy, keeps a selection
      if (selSym && it.t?.symbol === selSym) selOut = (selOut ?? true) && alpha <= 0.02
      if (off || (mask && Math.max(...mask) <= 0.001)) { if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'; return }
      if (Math.abs(p.x) < best && alpha > 0.5) { best = Math.abs(p.x); mid = it.desk }
      if (el.style.visibility !== 'visible') el.style.visibility = 'visible'
      const m = mask ? maskCss(mask) : ''
      if (bandMasks.get(el) !== m) { bandMasks.set(el, m); el.style.setProperty('mask-image', m); el.style.setProperty('-webkit-mask-image', m) }
      el.style.transform = `translateZ(${a.f}px) translate3d(${p.x * B3.k}px, ${top}px, ${p.z * B3.k}px) rotateY(${p.rot}rad) translate3d(-50%, 0px, 0px)`
      return
    }
    const ang = a.a0 + u / a.r
    if (selSym && it.t?.symbol === selSym) selOut = (selOut ?? true) && (ang < a.a0 + 0.02 || ang > a.a1 - 0.02) // its middle has passed an end of the rail
    if (Math.abs(ang) < best && ang <= a.a1 - 0.02) { best = Math.abs(ang); mid = it.desk }
    if (ang > a.a1 - 0.02) { if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'; return }
    if (el.style.visibility !== 'visible') el.style.visibility = 'visible' // cards start hidden (CSS) until placed: a new card never flashes unplaced
    el.style.transform = `${bandAxis(a)} rotateY(${ang}rad) translate3d(-50%, ${top}px, ${R}px)`
  })
  if (mid && mid !== bandNow.value) bandNow.value = mid
  if (selSym) { bandSelCheck = false; if (selOut !== false) closeWd() }
}
if (R10) { onMounted(() => { bandRaf = requestAnimationFrame(bandTick) }); onBeforeUnmount(() => cancelAnimationFrame(bandRaf)) }
/** v11: the strategy readout sits on the console desk's front (its projected box; the desk faces the camera) */
const consoleBox = computed(() => {
  const q = R11 && bandOn.value ? sides9.value?.console : null
  if (!q || q.length !== 4) return null
  const xs = q.map((p) => p.x), ys = q.map((p) => p.y), l = Math.min(...xs), t = Math.min(...ys) + TOP
  return { left: l, top: t, width: Math.max(...xs) - l, height: Math.max(...ys) - Math.min(...ys) }
})
const footStyle = computed(() => { const c = consoleBox.value; if (c) return { left: c.left + 'px', right: 'auto', top: c.top + 'px', width: c.width + 'px', height: c.height + 'px', fontSize: Math.max(8, Math.min(c.height / 4.6, c.width / 44)).toFixed(1) + 'px' }; return { top: stage.value.bottom + 'px', height: footH.value + 'px' } })
const cardH = computed(() => (portrait.value ? 50 : 62))
const TRADE_TOOLS = 40 // the In-trades sort/filter row; reserved so paging still fits the framed lane
const capOf = (k: 'wait' | 'trades') => (lane9On.value ? LANE9.cols * LANE9.rows : Math.max(1, Math.floor((laneRect(k).height - (portrait.value ? 52 : HEAD + LANE_PAD + 22) - (k === 'trades' ? TRADE_TOOLS : 0)) / (cardH.value + 8))))
// pinned = genuinely hot: an order for the next open or strong news (closeness already orders page one)
const isPinnedW = (w: WaitItem) => w.kind === 'order' || (news.value[w.symbol]?.heat ?? 0) >= 2
// Potential buys keep the alphabetical order inside their two groups (confirmed first): hot items no longer jump the queue (they still get the pinned outline)
const noPin = () => false
const wPage = computed(() => pageOf(waitCards.value, capOf('wait'), pages.wait, noPin))
/** Potential buys as groups: one page at a time on larger screens; every group side by side on a phone (swipe between them). */
const wGroups = computed(() => {
  if (!phone.value) return [wPage.value.shown]
  const n = pageOf(waitCards.value, PHONE_GROUP, 0, noPin).pages // same order as the paged lists (pinned first)
  return Array.from({ length: n }, (_, i) => pageOf(waitCards.value, PHONE_GROUP, i, noPin).shown)
})
const tPage = computed(() => pageOf(shownTradeCards.value, capOf('trades'), pages.trades, noPin)) // the filtered, user-sorted list (desks still use tradeCards)
const emptySlots = computed(() => (trades.value.length ? 0 : phone.value ? 1 : lane9On.value ? 0 : Math.min(3, capOf('trades'))))
const tfLabel = (tf: string) => ({ daily: '1D', weekly: '1W', '1h': '1H', '4h': '4H' } as Record<string, string>)[tf] ?? tf

/* ---------- side panels: KPIs and sectors ---------- */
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
  const n = openTrades.value.length
  const p = waitCards.value.length
  const tail = `${n} open${p ? ` · ${p} potential buys` : ''}`
  return c ? `Waiting: ${c.likely} likely, ${c.confirmed} confirmed · ${tail}` : tail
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
/** "How to read the floor" panel (lib/pageGuides.ts), opened from the ? in the header */
const helpOpen = ref(false)
/**
 * Dashboard-only (Dec 14, Jeremy: "a dashboard based site where I can pick and choose what details I want"): Strategies
 * and Market open as a sheet over the running floor (?panel=strategies|market), from the menu, the strategy strip under
 * the Trade Rail, or a stock's "Full view". Any stock / Market / Strategies link inside stays on the floor (lib/floorPanels.ts).
 * The portfolio opens from the wall; Lab stays reachable at /lab but is off the menu.
 */
const panelKind = computed<PanelKind | null>(() => (route.query.panel === 'strategies' || route.query.panel === 'market' ? route.query.panel : null))
const panelOpen = computed(() => !!panelKind.value)
function openPanel(kind: PanelKind, extra: Record<string, string> = {}) {
  router.replace({ query: panelQuery(route.query, kind, kind === 'market' && !extra.mt ? { mt: 'stocks', ...extra } : extra) }).catch(() => {})
}
function closePanel() {
  router.replace({ query: panelQuery(route.query, null) }).catch(() => {})
}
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
// opening/closing bell countdown chip (display only); recomputed once a second, not every frame
const nowSec = computed(() => Math.floor(now.value / 1000))
// Dec 11: the ring's fill is rounded to 1/500 and an unchanged result keeps the same object, so the page re-renders
// only when the chip really changes (a new object every second re-rendered the whole page, ~50 ms, and stalled the floor)
const bell = computed<ReturnType<typeof bellOf>>((prev) => {
  const b = bellOf(nowSec.value * 1000)
  b.frac = Math.round(b.frac * 500) / 500
  return prev && JSON.stringify(prev) === JSON.stringify(b) ? prev : b
})
const clock = computed(() => new Date(now.value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
/** mark time of an In trades card, in the viewer's own time zone */
const stamp = (x: string) => { const d = new Date(x); return d.toDateString() === new Date(now.value).toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) }
const lineIx = ref(0)
const lastSay = ref<string | null>(null)
// the status pill: one steady line (closed: how the list settles; open: how many meet every condition), with a
// short event line (a drop landed, a fill) shown in between when something happens
const lines = computed(() => {
  const out: string[] = []
  if (lastSay.value) out.push(lastSay.value)
  if (!prov.value?.marketOpen) out.push(closedLine(now.value))
  else out.push(`${readyStocks.value} ${readyStocks.value === 1 ? 'stock meets' : 'stocks meet'} every condition right now`)
  return out
})
const readyStocks = computed(() => new Set(waiting.value.filter((w) => closeness(w) >= 1).map((w) => w.symbol)).size)
const line = computed(() => lines.value[lineIx.value % Math.max(1, lines.value.length)] ?? '')

/* ---------- sparks ---------- */
// Dec 14: the last 30 closes come from one batch call per tick (/lquid/sparks) instead of a full stock analysis per symbol
let sparkQueue: string[] = []
let sparkTimer: ReturnType<typeof setTimeout> | null = null
async function loadSpark(sym: string) {
  if (sparks[sym]) return
  sparks[sym] = []
  sparkQueue.push(sym)
  if (sparkTimer) return
  sparkTimer = setTimeout(async () => {
    const batch = sparkQueue
    sparkQueue = []
    sparkTimer = null
    try { const d = (await lquidApi.sparks(batch, 30)).data || {}; for (const x of batch) if (d[x]?.length) sparks[x] = d[x] } catch { /* flat */ }
  }, 30)
}
/** A mini chart needs at least two different prices; fewer would draw a flat line that looks broken (Qucy, round 7). */
const hasSpark = (v: number[] | undefined) => new Set((v || []).filter((x) => Number.isFinite(x))).size >= 2
function sparkD(series: number[] | undefined, w: number, hh: number) {
  const v = (series || []).filter((x) => isFinite(x))
  if (v.length < 2) return `M0 ${hh / 2} L${w} ${hh / 2}`
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1
  return v.map((x, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * w).toFixed(1)} ${(hh - 2 - ((x - lo) / span) * (hh - 4)).toFixed(1)}`).join(' ')
}
const yOf = (series: number[], x: number) => { const lo = Math.min(...series, x), hi = Math.max(...series, x), span = hi - lo || 1; return 26 - ((x - lo) / span) * 24 }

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
  if (a.kind !== 'buy') { // the ceiling ticker keeps closed trades and stops hit for the rest of the session
    const stop = a.stop != null && a.price != null && a.price <= a.stop * 1.002
    const text = stop ? `stop hit at ${a.price!.toFixed(2)} · ${a.short}` : `closed ${a.pnlPct != null ? (a.pnlPct >= 0 ? '+' : '−') + Math.abs(a.pnlPct * 100).toFixed(1) + '%' : ''} · ${a.short}`.replace('closed  ·', 'closed ·')
    tickEvents.value = [{ id: a.id, sym: a.symbol, text, tone: stop || a.kind === 'loss' ? 'down' as const : 'up' as const, at: a.at }, ...tickEvents.value].slice(0, 12)
  }
}
const tickEvents = ref<FeedEvent[]>([])
// the ceiling ticker's feed (v9): the app's own headlines for In trades / Potential buys and the market, fills and stops, notable moves; minute resolution
const tickMin = computed(() => Math.floor(now.value / 60000))
const tickFeed = computed(() => {
  if (!V9) return null
  const t = tickMin.value * 60000, short = (k: string) => k
  const ev: FeedEvent[] = [...tickEvents.value]
  for (const e of deriveEvents(prov.value, pf.value, 30)) {
    if (e.kind !== 'entry' && e.kind !== 'exit') continue
    if (t - e.at > 36 * 36e5) continue
    ev.push({ id: e.key, sym: e.symbol, text: `${e.kind === 'entry' ? 'bought' : 'position closed'} · ${short(e.short)}`, tone: e.kind === 'entry' ? 'up' : 'flat', at: e.at })
  }
  const bd = breakdown.value?.breakdown ?? null
  const ai = breakdownRibbon(bd, t)
  return { news: newsRows.value, market: marketRows.value, wide: wideNews.value, gap: newsGaps(newsSources.value, newsFail.value), events: ev, held: tradeCards.value.map((c) => c.symbol), watched: waitCards.value.map((c) => c.symbol), now: t, ai, aiBtn: breakdown.value ? { title: bd ? `AI read of the news, ${ai.length} themes` : 'AI read of the news', fresh: ai.length > 0 } : null }
})
// while a card is expanded (and covers the pop-ups) their 30 s clock waits
function arm(id: string, ms: number) { clearTimeout(alertTimers.get(id)); alertTimers.set(id, setTimeout(() => (ex.value ? arm(id, 5000) : dismiss(id)), ms)) }
function dismiss(id: string) { clearTimeout(alertTimers.get(id)); alertTimers.delete(id); alerts.value = alerts.value.filter((x) => x.id !== id) }
const money = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: 0 })}`)
const popsStyle = computed(() => {
  if (portrait.value) return { left: '10px', right: '10px', bottom: '56px' }
  const pad = PAD(), lw = laneW.value, w = Math.min(380, W.value - 2 * (pad + lw + 40))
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
/** t2920u: each big-chart point's trading day ('YYYY-MM-DD'), to place the entry dot on the in-trade overlay chart */
const bigDates = reactive<Record<string, string[]>>({})
const ex = ref<{ kind: 'stock' | 'news'; symbol: string; side: string; headline?: string; from: { left: number; top: number; width: number; height: number }; open: boolean; cardGone?: boolean } | null>(null)
let exTimer: any
const shortOf = (id: string) => pf.value?.sleeves?.find((x: any) => x.id === id)?.short ?? id
function openEx(o: { kind: 'stock' | 'news'; symbol: string; side: string; headline?: string }, e: MouseEvent | null) {
  if (wallDetailOn.value && o.kind === 'stock') { openWd(o.symbol, o.side === 'right' || o.side === 'band' ? 'trade' : 'buy', o.side === 'left' ? 'wait' : o.side === 'right' ? 'trades' : o.side === 'band' ? 'band' : 'wall'); return } // v9 (t2916u): details go on the main screen
  const el = (e?.currentTarget as HTMLElement | undefined)?.closest('.lf-wc, .lf-tc, .lf-fi') as HTMLElement | null
  const r0 = root.value!.getBoundingClientRect(), r = el?.getBoundingClientRect()
  const from = r ? { left: r.left - r0.left, top: r.top - r0.top, width: r.width, height: r.height } : { left: W.value / 2, top: H.value / 2, width: 1, height: 1 }
  const swap = !!ex.value && ex.value.side === o.side
  ex.value = { ...o, from, open: swap }
  if (!swap) requestAnimationFrame(() => requestAnimationFrame(() => { if (ex.value) ex.value.open = true }))
  wallCtl.pause(Date.now()) // a manual selection holds the wall; it resumes after the idle interval
  if (o.symbol !== 'MARKET' && !bigCharts[o.symbol]) lquidApi.stock(o.symbol).then((x) => (bigCharts[o.symbol] = (x.data.chart || []).slice(-90).map((b: any) => b.c))).catch(() => {})
  clearTimeout(exTimer); exTimer = setTimeout(closeEx, 120000) // an unattended screen never stays frozen
}
/* ---- v9 main-screen detail (Dec 9, Jeremy t2916u) ---- */
const wallDetailOn = computed(() => V9 && !floorFlat.value)
/** Dec 12 (user mode): `from` is what was tapped; that part holds (the wall always, plus the band or that list) until the detail closes */
const wd = ref<{ symbol: string; side: 'buy' | 'trade' | 'desk'; from: 'wall' | 'band' | 'wait' | 'trades' | 'desk' } | null>(null)
const newsOpen = ref(false)
const WD_IDLE_MS = 180_000 // Dec 12: user mode holds for 3 min without a touch (was 1 min), then the room moves on
let wdTimer: any
function wdArm() { clearTimeout(wdTimer); if (wd.value) wdTimer = setTimeout(closeWd, WD_IDLE_MS) }
function openWd(symbol: string, side: 'buy' | 'trade' | 'desk', from: 'wall' | 'band' | 'wait' | 'trades' | 'desk' = side === 'desk' ? 'desk' : 'wall') {
  if (wd.value && wd.value.symbol === symbol && wd.value.from === from) { closeWd(); return } // Dec 12: the same item again unselects it; everything rotates again
  wd.value = { symbol, side, from }; newsOpen.value = false
  wallCtl.hold() // user mode: the wall stays on this until the detail closes
  loadCandles(symbol); loadWeekly(symbol)
  if (!bigCharts[symbol]) lquidApi.stock(symbol).then((x) => { const bs = (x.data.chart || []).slice(-90); bigDates[symbol] = bs.map((b: any) => String(b.d ?? '')); bigCharts[symbol] = bs.map((b: any) => b.c) }).catch(() => {})
  wdArm()
}
function closeWd() { clearTimeout(wdTimer); wd.value = null; newsOpen.value = false; wallCtl.resume(); wallT0 = Date.now() }
function onPick(p: { symbol: string; side: 'buy' | 'trade' | 'desk' }) { if (wallDetailOn.value) openWd(p.symbol, p.side, p.side === 'desk' ? 'desk' : 'wall') }
/* ---- LQ-12: find any watched stock by ticker or company name (display only) ---- */
const search = ref<InstanceType<typeof StockSearch> | null>(null)
/** tablets and phones (no keyboard to type on) get a search button in the header */
const touchQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(hover: none), (pointer: coarse)') : null
const touchUi = ref(!!touchQuery?.matches)
const onTouchQuery = (e: MediaQueryListEvent) => (touchUi.value = e.matches)
onMounted(() => touchQuery?.addEventListener?.('change', onTouchQuery))
onBeforeUnmount(() => touchQuery?.removeEventListener?.('change', onTouchQuery))
/** the stocks lquid watches (the scan universe), loaded when the search first opens and refreshed after 30 min */
const watched = shallowRef<{ symbol: string; name?: string; close?: number; change1d?: number | null }[]>([])
const watchedLoading = ref(false)
let watchedAt = 0
async function loadWatched() {
  if (watchedLoading.value || (watched.value.length && Date.now() - watchedAt < 30 * 60_000)) return
  watchedLoading.value = true
  try {
    const rows = (await lquidApi.stocks()).data?.rows
    if (Array.isArray(rows) && rows.length) {
      watched.value = rows.filter((r: any) => r?.symbol); watchedAt = Date.now()
      // the scan's close is from its nightly run; the latest stored close is what the stock view shows, so the list uses it too
      lquidApi.sparks(watched.value.map((r) => r.symbol).slice(0, 300), 5).then((r) => { lastClose.value = Object.fromEntries(Object.entries(r.data || {}).filter(([, v]) => Array.isArray(v) && v.length).map(([k, v]) => [k, v[v.length - 1]])) }).catch(() => {})
    }
  } catch { /* the stocks in trades and potential buys still show; the next opening tries again */ }
  finally { watchedLoading.value = false }
}
const lastClose = shallowRef<Record<string, number>>({})
const watchedBy = computed(() => new Map(watched.value.map((r) => [r.symbol, r])))
const nameOf = (sym: string) => names.value[sym] || (watchedBy.value.get(sym)?.name ? niceName(String(watchedBy.value.get(sym)!.name)) : '')
/** price for any stock: its trade or potential-buy price, else the latest close we have */
function lastPx(sym: string): number | null {
  const t = trades.value.find((x) => x.symbol === sym)?.price ?? waiting.value.find((x) => x.symbol === sym)?.price
  if (fin(t)) return t
  const c = candles[sym]
  if (c && typeof c === 'object' && fin(c.last)) return c.last
  const b = bigCharts[sym]
  if (b?.length && fin(b[b.length - 1])) return b[b.length - 1]
  const lc = lastClose.value[sym]
  if (fin(lc)) return lc
  const w = watchedBy.value.get(sym)?.close
  return fin(w) ? w : null
}
const searchList = computed<SearchStock[]>(() => {
  const inTrade = new Set(trades.value.filter((t) => !t.pending).map((t) => t.symbol)), buys = new Set(waiting.value.map((w) => w.symbol))
  const syms = [...new Set([...watched.value.map((r) => r.symbol), ...trades.value.map((t) => t.symbol), ...waiting.value.map((w) => w.symbol)])]
  return syms.map((s) => {
    const d = sec.value?.bySymbol?.[s]?.day ?? watchedBy.value.get(s)?.change1d
    return { symbol: s, name: nameOf(s), price: lastPx(s), day: fin(d) ? d : null, tag: inTrade.has(s) ? 'trade' : buys.has(s) ? 'buy' : null }
  })
})
/** Opens the picked stock the same way a tap on the ticker does: the main screen's detail, or the in-place card on the 2D floor */
function pickSearch(sym: string) {
  if (wallDetailOn.value) {
    if (wd.value?.symbol === sym) { wdArm(); return } // already open: keep it (a second open would close it)
    openWd(sym, trades.value.some((t) => t.symbol === sym) ? 'trade' : 'buy', 'wall')
    return
  }
  openEx({ kind: 'stock', symbol: sym, side: 'center' }, null)
}
/** On a computer: a letter or digit typed anywhere on the floor (not in a field, no sheet open) starts the search */
function searchKey(e: KeyboardEvent) {
  if (!search.value || search.value.isOpen() || panelOpen.value || helpOpen.value || !startsSearch(e)) return
  e.preventDefault()
  search.value.openWith(e.key)
}
onMounted(() => window.addEventListener('keydown', searchKey))
onBeforeUnmount(() => window.removeEventListener('keydown', searchKey))
function openNews() { newsOpen.value = true; wdArm() }
function wdActivity() { if (wd.value) wdArm() }
function wdKey(e: KeyboardEvent) { if (e.key === 'Escape' && panelOpen.value) { if (!document.querySelector('[data-testid=trade-drawer]')) closePanel(); return } if (e.key === 'Escape') { if (newsOpen.value) newsOpen.value = false; else if (wd.value) closeWd() } else wdActivity() }
const wdKind = computed<'buy' | 'trade'>(() => {
  const w = wd.value
  if (!w) return 'buy'
  if (w.side === 'trade') return 'trade'
  if (w.side === 'buy') return 'buy'
  return trades.value.some((t) => t.symbol === w.symbol && !t.pending) ? 'trade' : 'buy'
})
const wdRows = computed(() => (wd.value ? waiting.value.filter((w) => w.symbol === wd.value!.symbol) : []))
const wdTrade = computed(() => (wd.value ? trades.value.find((t) => t.symbol === wd.value!.symbol) ?? null : null))
const wdBoard = computed(() => (wd.value ? (prov.value?.board || []).filter((r: any) => r.symbol === wd.value!.symbol && (r.status === 'likely' || r.status === 'confirmed')) : []))
const wdSeries = computed(() => { const sym = wd.value?.symbol ?? ''; const b = bigCharts[sym] || wdRows.value[0]?.spark || (sparks[sym] ?? []); const px = wdTrade.value?.price ?? wdRows.value[0]?.price; return px ? [...b, px] : b })
/** t2920u: trading day for each wdSeries point (null for the appended live price / spark points, which carry no date) */
const wdDates = computed<(string | null)[]>(() => { const sym = wd.value?.symbol ?? ''; const b = bigCharts[sym]; const s = wdSeries.value; if (!b || !bigDates[sym]) return s.map(() => null); return s.map((_, i) => (i < b.length && bigDates[sym][i] ? bigDates[sym][i] : null)) })
const wdNews = computed<Headline[]>(() => { const sym = wd.value?.symbol; if (!sym) return []; return newsRows.value.filter((r) => r.symbol === sym) })
const newsViewRows = computed<NewsRow[]>(() => {
  const sym = wd.value?.symbol ?? ''
  const mk = (h: Headline, market = false): NewsRow => ({ symbol: h.symbol, headline: h.headline, source: h.source, when: stamp(h.publishedAt), label: h.label, score: h.score ?? 0, market })
  return [...wdNews.value.map((h) => mk(h)), ...marketRows.value.slice(0, 6).map((h) => mk(h, h.symbol !== sym))].slice(0, 14)
})
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const wdMoney = (v: number) => `$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 })}`
const wdData = computed<WallDetailData | null>(() => {
  const w = wd.value
  if (!w) return null
  const kind = wdKind.value, sym = w.symbol
  const price = wdTrade.value?.price ?? wdRows.value[0]?.price ?? lastPx(sym)
  const dayPct = sec.value?.bySymbol?.[sym]?.day ?? watchedBy.value.get(sym)?.change1d ?? null
  const c = candles[sym], lg = weeks[sym], cOk = !!c && typeof c === 'object', lgOk = !!lg && typeof lg === 'object'
  const tr0 = kind === 'trade' ? wdTrade.value : null, wr0 = kind === 'buy' ? wdRows.value[0] : null
  const lv: { v: number; k: 'entry' | 'stop' | 'target' | 'flag' }[] = tr0 && !tr0.pending ? [{ v: tr0.entry, k: 'entry' as const }, { v: tr0.stop as number, k: 'stop' as const }, { v: tr0.target as number, k: 'target' as const }].filter((l) => fin(l.v) && l.v > 0) : wr0?.firstPrice ? [{ v: wr0.firstPrice, k: 'flag' }] : []
  const chart: WallDetailData['chart'] = {
    D: cOk ? c.bars : lgOk ? lg.daily : [], W: lgOk ? lg.bars : [], M: lgOk ? lg.months : [], levels: lv,
    entryAt: tr0 && !tr0.pending && fin(tr0.entryAt) ? new Date(tr0.entryAt).toISOString() : null,
    loading: c === 'loading' || lg === 'loading' || (!c && !lg),
  }
  const base = { chart, kind: kind as WallDetailData['kind'], symbol: sym, name: nameOf(sym), sector: sectorOf(sym), price, dayPct: fin(dayPct) ? dayPct : null, series: wdSeries.value, seriesD: wdDates.value, newsCount: wdNews.value.length }
  if (kind === 'trade' && wdTrade.value) {
    const t = wdTrade.value
    const risk = t.stop != null && t.entry > t.stop ? t.entry - t.stop : null
    const r = risk && fin(t.price) ? (t.price - t.entry) / risk : null
    const shares = fin(t.cost) && t.entry ? t.cost / t.entry : null
    const held = fin(t.entryAt) ? heldLabel(now.value - t.entryAt) : '—'
    const pos = t.stop != null && t.target != null && t.target > t.stop ? Math.min(1, Math.max(0, (t.price - t.stop) / (t.target - t.stop))) : null
    const levels: WallDetailData['levels'] = [{ label: 'entry', v: t.entry, cls: 'entry' }]
    if (t.stop) levels.push({ label: 'stop', v: t.stop, cls: 'stop' })
    if (t.target) levels.push({ label: 'target', v: t.target, cls: 'target' })
    const tone = (v: number | null | undefined) => (v == null || Math.round(v * 10000) === 0 ? '' : v > 0 ? 'up' : 'down') as 'up' | 'down' | ''
    return {
      ...base, badge: t.pending ? 'Pending order' : 'In trades', levels, entry: t.pending ? null : { price: t.entry, at: fin(t.entryAt) ? t.entryAt! : null },
      stats: [
        { k: 'Entry', v: t.entry.toFixed(2) },
        { k: 'P&L', v: t.pending ? '—' : pct(t.pnlPct, 1, true), sub: !t.pending && fin(t.pnl) ? pnlUsd(t.pnl) : undefined, tone: t.pending ? '' : tone(t.pnlPct) },
        { k: 'R multiple', v: r == null ? '—' : `${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(2)}R`, tone: tone(r) },
        { k: 'Stop', v: t.stop != null ? t.stop.toFixed(2) : '—' },
        { k: 'Target', v: t.target != null ? t.target.toFixed(2) : '—' },
        { k: 'Held', v: held },
        { k: 'Strategy', v: strategyCode(t.strategyId), sub: t.short },
        { k: 'Size', v: shares != null ? `${+shares.toFixed(2)} sh` : '—', sub: fin(t.cost) ? wdMoney(t.cost) : undefined },
      ],
      track: { stop: t.stop != null ? t.stop.toFixed(2) : '—', now: t.price.toFixed(2), target: t.target != null ? t.target.toFixed(2) : '—', pos },
    }
  }
  const b = wdBoard.value[0], wr = wdRows.value[0]
  if (!b && !wr) { // LQ-12: a watched stock that is neither in a trade nor a potential buy: its chart and price only
    const wk = sec.value?.bySymbol?.[sym]?.week
    const tn = (v: number | null) => (v == null || Math.round(v * 10000) === 0 ? '' : v > 0 ? 'up' : 'down') as 'up' | 'down' | ''
    return {
      ...base, kind: 'watch', badge: 'Watching', levels: [],
      stats: [
        { k: 'Price', v: price != null ? price.toFixed(2) : '—', sub: price != null && !wdTrade.value ? 'last close' : undefined },
        { k: 'Today', v: base.dayPct != null ? pct(base.dayPct, 1, true) : '—', tone: tn(base.dayPct) },
        { k: 'Week', v: fin(wk) ? pct(wk, 1, true) : '—', tone: fin(wk) ? tn(wk) : '' },
        { k: 'Sector', v: base.sector || '—' },
      ],
      note: 'Not in a trade or a potential buy right now. lquid watches it for its strategies.',
    }
  }
  const sid = b?.strategyId ?? wr?.strategyId ?? ''
  const met = b?.met ?? wr?.met, of = b?.of ?? wr?.of
  const missing: string[] = Array.isArray(b?.missingNow) ? b.missingNow : []
  const conds: { text: string; ok: boolean }[] = []
  if (b?.trigger) conds.push({ text: b.trigger, ok: true })
  for (const m of missing) conds.push({ text: m, ok: false })
  const shown = conds.slice(0, 5)
  const levels: WallDetailData['levels'] = []
  if (wr?.firstPrice) levels.push({ label: 'flagged at', v: wr.firstPrice, cls: 'flag' })
  const since = wr?.firstPrice && price ? price / wr.firstPrice - 1 : null
  const status = b?.status === 'confirmed' || wr?.kind === 'order' ? 'Confirmed' : 'Likely'
  return {
    ...base, badge: 'Potential buy', levels,
    stats: [
      { k: 'Strategy', v: sid ? strategyCode(sid) : '—', sub: wr?.short ?? (sid ? shortOf(sid) : undefined) },
      { k: 'Conditions', v: met != null && of != null ? `${met} of ${of}` : '—', sub: status },
      { k: 'Price', v: price != null ? price.toFixed(2) : '—' },
      { k: 'Since flagged', v: since == null ? '—' : pct(since, 1, true), sub: wr?.firstPrice ? `flagged at ${wr.firstPrice.toFixed(2)}` : undefined, tone: since == null ? '' : since >= 0 ? 'up' : 'down' },
    ],
    setup: { title: `Setup · ${status}${met != null && of != null ? ` · ${met} of ${of} conditions` : ''}`, trigger: '', conds: shown, more: conds.length > shown.length ? `+${conds.length - shown.length} more` : '' },
  }
})
function closeEx() { clearTimeout(exTimer); if (!ex.value) return; ex.value.open = false; setTimeout(() => { if (ex.value && !ex.value.open) { ex.value = null } }, 300) }
/** The detail pops out beside its card: to the right of a Potential buy, to the left of a trade; lists stay visible. */
const exBox = computed(() => {
  const e = ex.value
  if (!e) return null
  if (portrait.value) return { left: 10, top: TOP + 8, width: W.value - 20, height: H.value - TOP - 18 }
  const pad = PAD(), lw = laneW.value, gap = 16
  const room = W.value - 2 * (pad + lw + gap)
  const width = Math.max(300, Math.min(760, room))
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
const exPrice = computed(() => exTrade.value?.price ?? exRows.value[0]?.price ?? (ex.value ? lastPx(ex.value.symbol) : null))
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
 * New Potential buys (since the last load): the strategy desks that produced them flash, and the new cards glow on
 * page one.
 */
function announce(newKeys: string[], label?: string) {
  if (!newKeys.length) return
  const ids = [...new Set(newKeys.map((k) => k.split('|')[0]))].filter((id) => desks.value.some((d) => d.strategyId === id))
  floor.value?.flash(floorIds(ids))
  pages.wait = 0
  newKeys.forEach((k, i) => setTimeout(() => { hits.add(k); setTimeout(() => hits.delete(k), 1600) }, 140 * i))
  lastSay.value = label ?? `${newKeys.length} new ${newKeys.length === 1 ? 'potential buy' : 'potential buys'}`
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
/** Watch-only BTC summary for the dashboard tile. Fetched separately so it never mixes into paper equity or stats. */
const btcOwned = ref<{ qty: number; value: number | null; pnl: number | null; pnlPct: number | null } | null>(null)
async function loadBtc() {
  try {
    const o = (await lquidApi.crypto()).data
    const row = (o.byAsset || []).find((a: any) => a.asset === 'BTC')
    btcOwned.value = row && row.qty > 0 ? { qty: row.qty, value: row.value ?? null, pnl: row.pnl ?? null, pnlPct: row.pnlPct ?? null } : null
  } catch { /* keep last known tile */ }
}

async function load() {
  const done = (k: 'prov' | 'pf') => [(r: any) => { boot[k] = true; return r }, (e: unknown) => { boot[k] = true; throw e }] as const // a failed request still ends its loading step
  const [a, b] = await Promise.allSettled([lquidApi.provisional().then(...done('prov')), lquidApi.portfolio().then(...done('pf'))])
  perfEvent('load')
  const p = a.status === 'fulfilled' ? a.value.data : prov.value
  const q = b.status === 'fulfilled' ? b.value.data : pf.value
  if (p?.now) skew.value = Date.parse(p.now) - Date.now()
  const before = new Map<string, { el: HTMLElement; r: DOMRect }>()
  for (const w of wPage.value.shown) { const x = shotOf(w.key); if (x) for (const k of w.keys) before.set(k, x) }
  prov.value = p; pf.value = q
  const nowOpen = deriveTrades(q), nowWait = withoutPending(deriveWaiting(p, q), nowOpen)
  for (const t of nowOpen) loadSpark(t.symbol)
  if (!first) {
    await new Promise((r) => requestAnimationFrame(r))
    announce(nowWait.map((w) => w.key).filter((k) => !prevWait.has(k)))
    for (const k of added(prevOpen, nowOpen)) {
      const b = before.get(k)
      floor.value?.trade(floorIds([k.split('|')[0]]))
      const it = nowOpen.find((t) => t.key === k)
      lastSay.value = it?.pending ? `${k.split('|')[1]} order placed · fills at the open` : `${k.split('|')[1]} moved into a trade`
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
    // the running bundle vs the published one (entry file names change with every build, also in the watcher's rebuilds)
    const mine = (document.querySelector('script[type=module][src*="/assets/index-"]') as HTMLScriptElement | null)?.getAttribute('src')?.replace(/^\//, '') ?? null
    if (v?.entry && mine) { if (v.entry === mine) return }
    else if (!v?.id || typeof __BUILD_ID__ === 'undefined' || v.id === __BUILD_ID__ || String(v.id).startsWith(__BUILD_ID__ + '#')) return
    // never mid-interaction: no open detail, no pop-up, no click/touch in the last 45 s
    if (ex.value || alerts.value.length || Date.now() - lastInput < 10_000) return // Dec 21 (Jeremy): live development, updates show within seconds
    location.reload()
  } catch { /* offline: try again later */ }
}
let lastInput = 0
async function loadSlow() {
  const syms = [...new Set([...waiting.value.map((w) => w.symbol), ...trades.value.map((t) => t.symbol)])]
  const [n, s, x, m] = await Promise.allSettled([api.get('/lquid/news/live', { params: { symbols: syms.join(','), hours: 72 } }), lquidApi.status(), api.get('/lquid/sectors/live'), api.get('/lquid/news/market', { params: { symbols: syms.join(','), hours: 36 } })])
  if (m.status === 'fulfilled') { wideNews.value = (m.value.data.items || []).map((r: WideStory) => ({ ...r, headline: decode(r.headline || '') })); newsSources.value = m.value.data.sources || null }
  newsFail.value = { market: m.status !== 'fulfilled', stocks: n.status !== 'fulfilled' }
  if (x.status === 'fulfilled') sec.value = x.value.data
  lquidApi.health().then((r) => (health.value = r.data)).catch(() => {})
  lquidApi.session(1).then((r) => (sessionDay.value = r.data)).catch(() => {}) // keeps the last read on an error
  if (BARO_ON) lquidApi.journal(3).then((r) => (baro.value = buildBaro(r.data))).catch(() => {}) // keeps the last one on an error
  loadBreakdown()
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
let pollTimer: any, slowTimer: any, tickTimer: any, sayTimer: any, btcTimer: any
const touchUntil = { wait: 0, trades: 0 }
const SWIPE_HOLD_MS = 10_000 // Dec 12: after a touch or swipe on a list (nothing selected) it turns pages again 10 s later (was 30 s)
const touchHold = (k: 'wait' | 'trades') => { touchUntil[k] = Date.now() + SWIPE_HOLD_MS }
/* ---- Dec 12: one-finger swipes on the tablet floor (v10): up/down pages a side list; left/right moves the Trade Rail ---- */
const laneSwOn = computed(() => lane10.value && !phone.value)
/** the list follows the finger: set on the element itself (state here would redraw the whole page on every move) */
const laneEl = (k: 'wait' | 'trades') => root.value?.querySelector(`[data-testid=${k === 'wait' ? 'live-waiting' : 'live-trades'}] .lf-cards:not(.pgx-leave-active)`) as HTMLElement | null
function laneShift(k: 'wait' | 'trades', d: number | null) {
  const el = laneEl(k)
  if (!el) return
  if (d == null) { el.style.transition = 'transform .25s ease-out'; el.style.transform = ''; return }
  el.style.transition = 'none'; el.style.transform = `translateY(${Math.max(-90, Math.min(90, d * 0.5))}px)`
}
function laneSwipe(k: 'wait' | 'trades') {
  return swipe({
    axis: 'y',
    onStart: () => { touchUntil[k] = Date.now() + SWIPE_HOLD_MS },
    onMove: (d) => laneShift(k, d),
    onEnd: (d, v) => {
      laneShift(k, null)
      if (Math.abs(d) > 40 || Math.abs(v) > 0.4) lanePage(k, d < 0 ? 1 : -1) // up: next page; down: the one before (wraps)
      touchUntil[k] = Date.now() + SWIPE_HOLD_MS
    },
    mouse: true, // Dec 14: on a desktop a mouse drag up/down pages the list like a finger (a click still opens the card)
  })
}
function lanePage(k: 'wait' | 'trades', dir: 1 | -1) {
  pages[k] = (k === 'wait' ? wPage.value.page : tPage.value.page) + dir
  // Dec 13: swiping the selected card off its page lets it go (the detail closes, everything rotates again)
  const w = wd.value, shown: { symbol: string }[] = k === 'wait' ? wPage.value.shown : tPage.value.shown
  if (w?.from === k && !shown.some((x) => x.symbol === w.symbol)) closeWd()
}
/** Dec 14: the mouse wheel (or a two-finger trackpad swipe) over a side list turns one page per notch; a trackpad's stream of small steps adds up, then waits a beat */
const laneWheelAcc = { wait: 0, trades: 0 }, laneWheelAt = { wait: 0, trades: 0 }
function laneWheel(k: 'wait' | 'trades', e: WheelEvent) {
  if (!laneSwOn.value || e.ctrlKey || (k === 'wait' ? wPage.value.pages : tPage.value.pages) < 2) return
  e.preventDefault()
  touchUntil[k] = Date.now() + SWIPE_HOLD_MS
  const now = performance.now()
  if (now - laneWheelAt[k] < 450) return // one page per gesture
  laneWheelAcc[k] += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
  if (Math.abs(laneWheelAcc[k]) < 40) return
  lanePage(k, laneWheelAcc[k] > 0 ? 1 : -1)
  laneWheelAcc[k] = 0; laneWheelAt[k] = now
}
const sw = { wait: laneSwipe('wait'), trades: laneSwipe('trades') }
/* ---- Dec 12: two fingers pinch-zoom the floor (1x to 4x) and pan it while zoomed; one finger stays for the swipes.
   Our own zoom (not the browser's), so the two never fight. Kept out of Vue state: no page redraw per finger move. ---- */
const zoom = { z: 1, tx: 0, ty: 0 }
const ZMAX = 4
const fitK = () => (tabletFit.value ? Math.min(vp.w / 1920, vp.h / 1080) : 1)
function zoomApply(anim = false) {
  const el = root.value
  if (!el) return
  // the CSS translate and scale properties apply before the tablet fit's own transform (which Vue keeps writing), so they compose
  el.style.transition = anim ? 'translate .25s ease-out, scale .25s ease-out' : 'none'
  el.style.transformOrigin = '0 0'
  el.style.translate = zoom.z === 1 ? '' : `${zoom.tx}px ${zoom.ty}px`
  el.style.scale = zoom.z === 1 ? '' : String(zoom.z)
}
const touches = new Map<number, { x: number; y: number }>()
let pinch: { d0: number; z0: number; px: number; py: number; L: number; T: number; w: number; h: number } | null = null, pinchSwallow = 0, zRaf = 0
const two = () => { const [a, b] = [...touches.values()]; return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) } }
function zPointerDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' || !laneSwOn.value) return
  if ((e.target as Element | null)?.closest?.('[data-own-pinch]')) return // LQ-10: a pinch on the stock chart zooms the chart, not the floor
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (touches.size === 2) {
    sw.wait.cancel(); sw.trades.cancel(); bandSw.cancel()
    const t = two(), r = root.value!.getBoundingClientRect(), S = fitK() * zoom.z
    const el = root.value!
    // the floor point under the fingers, and the floor's box (read once: reading layout on every move costs frames)
    pinch = { d0: Math.max(10, t.d), z0: zoom.z, px: (t.mx - r.left) / S, py: (t.my - r.top) / S, L: el.offsetLeft, T: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }
    el.style.willChange = 'translate, scale' // while pinching the browser scales the floor's picture instead of redrawing it each move
  }
}
function zPointerMove(e: PointerEvent) {
  if (!touches.has(e.pointerId)) return
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (!pinch || touches.size < 2 || zRaf) return
  zRaf = requestAnimationFrame(zStep) // at most once a frame, with the latest finger positions
}
function zStep() {
  zRaf = 0
  const p = pinch
  if (!p || touches.size < 2) return
  const t = two(), k = fitK()
  zoom.z = Math.max(1, Math.min(ZMAX, (p.z0 * t.d) / p.d0))
  const S = k * zoom.z
  // keep that floor point under the fingers' midpoint (two fingers moving together pan); never past the edges
  zoom.tx = Math.min(0, Math.max(k * p.w - S * p.w, t.mx - p.L - p.px * S))
  zoom.ty = Math.min(0, Math.max(k * p.h - S * p.h, t.my - p.T - p.py * S))
  zoomApply()
}
function zPointerUp(e: PointerEvent) {
  if (!touches.delete(e.pointerId)) return
  if (pinch && touches.size < 2) {
    pinch = null; pinchSwallow = performance.now() + 400 // lifting the fingers is not a tap
    cancelAnimationFrame(zRaf); zRaf = 0
    if (root.value) root.value.style.willChange = '' // one sharp redraw at the final zoom
    if (zoom.z < 1.05) { zoom.z = 1; zoom.tx = 0; zoom.ty = 0; zoomApply(true) } // pinched back out: the normal view
  }
}
function zClick(e: Event) { if (performance.now() < pinchSwallow) { e.stopImmediatePropagation(); e.preventDefault() } }
/** Dec 12: no browser pinch or double-tap zoom on the floor (it fought the swipes); other pages keep it. CSS touch-action does most of it. */
let vpWas: string | null = null
const noGesture = (e: Event) => e.preventDefault() // Safari's own pinch event
onMounted(() => {
  const m = document.querySelector('meta[name=viewport]')
  if (m) { vpWas = m.getAttribute('content'); m.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no') }
  document.addEventListener('gesturestart', noGesture)
})
onBeforeUnmount(() => {
  const m = document.querySelector('meta[name=viewport]')
  if (m && vpWas != null) m.setAttribute('content', vpWas)
  document.removeEventListener('gesturestart', noGesture)
})
let pv0 = performance.now(), pvAnnounce = false, pvRiver = false // pvRiver = preview slide done
let upT = 0
onBeforeUpdate(() => { upT = performance.now() })
onUpdated(() => perfAdd('page render', performance.now() - upT))
function tick() { perfTime('clock tick', tick0) }
function tick0() {
  now.value = Date.now() + skew.value
  stepWall()
  if (!floor.value || !prov.value) return
  if (preview) {
    // preview: a 30 s cycle; strategies with items flash as if they had new buys, and a card slides into trades
    const t = ((performance.now() - pv0) / 1000) % 30
    if (t >= 17.5 && !pvAnnounce) { pvAnnounce = true; announce(wPage.value.shown.slice(0, 4).flatMap((w) => w.keys), 'Preview: how new buys arrive') }
    if (t >= 23 && !pvRiver) {
      pvRiver = true
      const w = wPage.value.shown[1]
      const x = w ? shotOf(w.key) : null
      if (x) { lastSay.value = `Preview: ${w!.symbol} sliding into trades shows how a fill travels`; slideCard(x.el, x.r, null, () => { slotGlow.value = true; setTimeout(() => (slotGlow.value = false), 1500) }) }
    }
    if (t < 1) { pvAnnounce = false; pvRiver = false }
    return
  }
}
function jump(k: 'wait' | 'trades', page: number) { if (page === (k === 'wait' ? wPage.value.page : tPage.value.page) && touchUntil[k] > Date.now()) { touchUntil[k] = 0; return } /* Dec 12: the same dot again lets the pages turn again */ pages[k] = page; touchUntil[k] = Date.now() + PAGE_RESUME_MS; setTimeout(() => wallCtl.restart(k === 'wait' ? 'buy' : 'trade', wallView(), Date.now()), 0) }
/** The list pages turn when the wall has shown that group (index first, then each card top to bottom). */
function turnPage(k: 'wait' | 'trades') {
  const t = Date.now(), exSide = ex.value?.side ?? (wd.value?.from === 'wait' ? 'left' : wd.value?.from === 'trades' ? 'right' : undefined) // the list holding the selected card stays put while its detail is open
  perfEvent('page')
  if (k === 'wait' && !hold.wait && exSide !== 'left' && t > touchUntil.wait && wPage.value.pages > 1) pages.wait++
  if (k === 'trades' && !hold.trades && exSide !== 'right' && t > touchUntil.trades && tPage.value.pages > 1) pages.trades++
}

/* ---------- market wall: one shared rotation (brief §5) ---------- */
const wallCtl = new WallRotation(R10 ? WALL_FAST : WALL_DEFAULTS) // v10: 4-5 s per chart
const wallItem = shallowRef<WallItem | null>(null)
const wallHi = shallowRef<{ side: 'buy' | 'trade'; symbol: string } | null>(null)
const candles = reactive<Record<string, { at: number; bars: any[]; change: number | null; asOf: string | null; last: number | null } | 'loading' | 'none'>>({})
const inflight = new Set<string>(), noneAt: Record<string, number> = {}
/** Dec 11: chart responses land together every 1.5 s (each one alone re-rendered the whole page, ~100 ms, and stalled the floor). */
const candleBatch = new Map<string, any>()
let candleFlush: ReturnType<typeof setTimeout> | undefined
function putCandles(sym: string, v: any) {
  candleBatch.set(sym, v)
  candleFlush ??= setTimeout(() => { candleFlush = undefined; perfEvent(`charts×${candleBatch.size}`); for (const [k, x] of candleBatch) candles[k] = x; candleBatch.clear() }, 1500)
}
async function loadCandles(sym: string) {
  const c = candles[sym]
  if (inflight.has(sym) || candleBatch.has(sym) || (c && c !== 'loading' && Date.now() - (c === 'none' ? noneAt[sym] ?? 0 : c.at) < 10 * 60_000)) return
  inflight.add(sym)
  if (!c) candles[sym] = 'loading' // a refresh keeps the old numbers up until the new ones arrive
  try { const d = (await lquidApi.stock(sym)).data; putCandles(sym, { at: Date.now(), bars: (d.chart || []).slice(-64), change: d.change1d ?? null, asOf: d.asOf ?? null, last: d.chart?.length ? d.chart[d.chart.length - 1].c : null }) }
  catch { if (!c || c === 'loading' || c === 'none') { candles[sym] = 'none'; noneAt[sym] = Date.now() } }
  finally { inflight.delete(sym) }
}
/**
 * Long history for the big screen (display only): about three years of daily bars from the stock read, kept as the
 * last 64 days, ~100 weeks and the months. v10 plays each chart as Day, Week, Month; other rooms use the weeks for indices.
 */
const weeks = reactive<Record<string, { at: number; daily: any[]; bars: any[]; months: any[]; asOf: string | null } | 'loading' | 'none'>>({})
const weeksNoneAt: Record<string, number> = {}
async function loadWeekly(sym: string) {
  const c = weeks[sym]
  if (c === 'loading' || (c && Date.now() - (c === 'none' ? weeksNoneAt[sym] ?? 0 : c.at) < 30 * 60_000)) return // a miss waits 30 min too (the daily chart shows meanwhile)
  weeks[sym] = 'loading'
  try {
    const d = (await lquidApi.stock(sym, 800)).data, ch = d.chart || [], w = weekly(ch)
    if (w.length > 4) weeks[sym] = { at: Date.now(), daily: ch.slice(-64), bars: w.slice(-100), months: monthly(ch).slice(-40), asOf: d.asOf ?? null }
    else { weeks[sym] = 'none'; weeksNoneAt[sym] = Date.now() }
  } catch { weeks[sym] = 'none'; weeksNoneAt[sym] = Date.now() }
}
/** v10: which view of the current chart is up (Day, Week, Month), from the time since the item started */
const TFS = ['D', 'W', 'M'] as const
const wallTf = ref<(typeof TFS)[number]>('D')
let wallT0 = 0
const wallNews = computed(() => {
  // only headlines the scorer called bullish or bearish (a real score), about a stock on screen or the market
  const on = new Set([...wPage.value.shown.map((w) => w.symbol), ...tPage.value.shown.map((t) => t.symbol)])
  return [...newsRows.value.filter((r) => on.has(r.symbol)), ...marketRows.value].find((r) => (r.label === 'bullish' || r.label === 'bearish') && typeof r.score === 'number' && r.score !== 0 && r.headline) ?? null
})
// round 7 (Jeremy): no headlines on the main screen (news is kept for the drum's news mode later); charts and indices only
const uniq = (a: string[]) => [...new Set(a)]
// v10: the wall walks the whole lists (the side screens page on their own timer); otherwise the cards on screen
const wallView = () => lane10.value
  ? ({ buys: uniq(waitCards.value.map((w) => w.symbol)), trades: uniq(tradeCards.value.map((t) => t.symbol)), pending: tradeCards.value.filter((t) => t.pending).map((t) => t.symbol), news: null, baro: null })
  : ({ buys: wPage.value.shown.map((w) => w.symbol), trades: tPage.value.shown.map((t) => t.symbol), pending: tPage.value.shown.filter((t) => t.pending).map((t) => t.symbol), news: null, baro: null }) // Dec 12: the barometer moved to the wall's right panel (Market, Crypto pages)
/** Round 7: after a full pass through both lists the panels clear for QUIET_MS so the skyline shows (not on a phone, not with reduced motion). */
const gate = new RotationGate()
const quiet = ref(false)
let quietTimer: ReturnType<typeof setTimeout> | undefined
function endQuiet() {
  if (!quiet.value) return
  clearTimeout(quietTimer); quiet.value = false
  const t = Date.now(); wallCtl.restart('buy', wallView(), t); wallCtl.restart('trade', wallView(), t)
}
watch(() => !!ex.value, (open) => { if (open) endQuiet() }) // a card opened during the pause brings the panels back at once
function startQuiet() {
  quiet.value = true; wallHi.value = null
  quietTimer = setTimeout(() => { quiet.value = false; const t = Date.now(); wallCtl.restart('buy', wallView(), t); wallCtl.restart('trade', wallView(), t) }, QUIET_MS)
}
function stepWall() {
  if (quiet.value) return // the empty view: the wall holds its place until the panels return
  const st = wallCtl.step(Date.now(), wallView())
  if (st.advance) {
    const side = st.advance, mine = side === 'buy' ? wPage.value : tPage.value, other = side === 'buy' ? tPage.value : wPage.value
    const due = gate.finish(side, mine.pages <= 1 || mine.page >= mine.pages - 1, other.shown.length === 0)
    if (!lane10.value) turnPage(side === 'buy' ? 'wait' : 'trades') // v10: the lanes keep their own page timer
    if (due && !reduced && !phone.value && !ex.value && !hold.wait && !hold.trades && !st.paused && waitCards.value.length + tradeCards.value.length > 0) { startQuiet(); return }
  }
  const it = st.item
  if (wallItem.value?.kind !== it.kind || (it.kind === 'news' || it.kind === 'baro' ? (wallItem.value as any).id !== it.id : (wallItem.value as any)?.symbol !== it.symbol)) {
    perfEvent('wall')
    wallT0 = Date.now()
    if (it.kind === 'news') wallNewsSnap = wallNews.value // the headline shown is fixed when its turn starts (paging can't blank it)
    wallItem.value = it
  }
  if ((wallHi.value?.symbol ?? null) !== (st.highlight?.symbol ?? null) || wallHi.value?.side !== st.highlight?.side) wallHi.value = st.highlight
  if (it.kind === 'index' || it.kind === 'stock') loadCandles(it.symbol)
  if (it.kind === 'index' || (R10 && it.kind === 'stock')) loadWeekly(it.symbol)
  if (R10 && !wd.value) { const tf = TFS[Math.min(2, Math.floor((Date.now() - wallT0) / WALL_TF_MS))]; if (tf !== wallTf.value) wallTf.value = tf } // user mode: the view holds too
  if (R10) for (const s of wallCtl.upcoming(2)) loadWeekly(s)
  // prefetch the next few so the wall never waits
  for (const s of [...wallCtl.upcoming(3), ...wallView().buys.slice(0, 3), ...wallView().trades.slice(0, 2), ...HEAD_IDX.map((x) => x.symbol)]) loadCandles(s)
  for (const x of WALL_DEFAULTS.indices) loadWeekly(x.symbol)
}
const IDX = Object.fromEntries(WALL_DEFAULTS.indices.map((x) => [x.symbol, x.label]))
const HEAD_IDX = [{ symbol: 'SPY', label: 'S&P 500' }, { symbol: 'QQQ', label: 'Nasdaq-100' }, { symbol: '^DJI', label: 'Dow' }]
const EXT_KIND_LABEL: Record<string, string> = { pre: 'Pre-market (info only, not a fill)', post: 'After-hours (info only, not a fill)', regular: 'last daily close' }
const indices = computed(() => HEAD_IDX.map((x) => {
  const c = candles[x.symbol]
  const ext = status.value?.extendedQuotes?.[x.symbol] ?? status.value?.extendedQuotes?.[x.symbol.replace('^', '')]
  const change = ext?.change ?? (c && typeof c === 'object' ? c.change : null)
  const asOf = ext?.time ? new Date(ext.time).toISOString() : (c && typeof c === 'object' ? c.asOf : null)
  const missing = !ext && c === 'none'
  return { ...x, change, asOf, missing, extKind: ext?.kind ?? null }
}))
/** Portfolio periods for the wall (Day, Week, Month, Year, Total), from the stored equity curve. */
const pfList = computed(() => { const p = pf.value; return p?.ready && p.equityCurve?.length ? pfPeriods(p.equityCurve, p.equity ?? null, { change: p.today?.change ?? null, pct: p.today?.changePct ?? null }, p.startedOn ?? null, p.returnPct ?? null) : undefined })
let lastChart: WallData['chart'] = null, wallNewsSnap: Headline | null = null
const wallData = computed<WallData>(() => {
  const p = pf.value
  const it = wallItem.value
  let chart: WallData['chart'] = null, newsItem: WallData['news'] = null
  if (it?.kind === 'news') {
    const r = wallNewsSnap
    if (r) newsItem = { symbol: r.symbol, headline: r.headline, label: r.label, score: r.score, source: r.source, when: stamp(r.publishedAt) }
  }
  const baroItem = it?.kind === 'baro' ? baro.value : null
  if (it && (it.kind === 'index' || it.kind === 'stock')) {
    const c = candles[it.symbol], ok = c && typeof c === 'object'
    const card = it.kind === 'stock' ? (it.side === 'buy' ? waiting.value.find((w) => w.symbol === it.symbol) : trades.value.find((t) => t.symbol === it.symbol)) : null
    const lg = R10 || it.kind === 'index' ? weeks[it.symbol] : null, lgOk = !!lg && typeof lg === 'object'
    // v10: Day, Week, Month in turn; other rooms: weekly for indices, daily for stocks
    const tf = R10 ? (lgOk ? wallTf.value : 'D') : it.kind === 'index' && lgOk ? 'W' : 'D'
    const wk = lg, wkOk = lgOk && tf !== 'D'
    const tr = it.kind === 'stock' && it.side === 'trade' ? (card as any) : null
    const one = tr && (tr.strats?.length ?? 1) === 1 // one strategy holds it: its own entry, stop and target
    const price = (card as any)?.price ?? (wkOk ? (wk as any).bars.at(-1)?.c ?? null : ok ? c.last : null)
    chart = {
      key: `${it.kind}:${it.symbol}:${tf}`, symbol: it.kind === 'stock' ? it.symbol : null,
      title: it.kind === 'index' ? IDX[it.symbol] ?? it.symbol : it.symbol,
      sub: it.kind === 'index' ? it.symbol : names.value[it.symbol] ?? wallSub(it),
      tf: '1' + tf, tfs: R10 ? [...TFS] : undefined, price, change: ok ? c.change : null,
      candles: tf === 'W' ? (wk as any).bars : tf === 'M' ? (wk as any).months : ok ? c.bars : lgOk ? (lg as any).daily : [], bars: tf === 'W' ? 100 : tf === 'M' ? 40 : 64,
      levels: one ? [{ v: tr.entry, k: 'entry' as const }, { v: tr.stop, k: 'stop' as const }, { v: tr.target, k: 'target' as const }].filter((l) => typeof l.v === 'number' && l.v > 0) : [],
      entryAt: typeof tr?.entryAt === 'number' && Number.isFinite(tr.entryAt) ? new Date(tr.entryAt).toISOString() : null,
      note: wkOk ? `${tf === 'W' ? `Weekly bars · ${(wk as any).bars.length} weeks` : `Monthly bars · ${(wk as any).months.length} months`} · last close ${(wk as any).asOf ?? ''}${tr ? ' · entry, stop and target lines' : ''} · volume by price on the right` : ok ? `Daily bars · last close ${c.asOf ?? ''}${tr ? ' · entry, stop and target lines' : ''}${it.kind === 'stock' && (card as any)?.price != null ? ' · price from the latest check' : ''}` : 'Chart unavailable',
    }
    const has = ok || wkOk || (lgOk && tf === 'D')
    if (!has && c !== 'none' && lastChart) chart = lastChart // still loading: keep the previous chart up rather than flash
    else if (has) lastChart = chart
  }
  if (!chart && !newsItem && !baroItem) chart = lastChart // never a blank wall: keep the last chart up
  const sc = scan.value
  return {
    pf: p?.ready ? { equity: p.equity, today: p.today?.change ?? null, todayPct: p.today?.changePct ?? null, openPnl: openPnl.value, realized: realized.value, returnPct: p.returnPct ?? null, invested: p.invested ?? null, cash: p.cash ?? null, periods: pfList.value } : null,
    market: BARO_ON ? baro.value : null,
    sectors: (sec.value?.sectors || []).map((x) => ({ sector: x.sector, short: secShort(x.sector), day: x.day, week: x.week })),
    chart, news: newsItem, baro: baroItem,
    status: !sc.ok ? 'Last watch step failed · showing the last known list' : sc.stale ? `Watch step delayed · as of ${sc.lastAt ? new Date(sc.lastAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}` : attention.value ? attention.value.replace(' · tap for details', '') : null,
  }
})
/** Candles for the desk monitors (same cache as the wall), keyed by symbol. */
const deskCharts = computed(() => { const o: Record<string, { bars: any[]; change: number | null; last: number | null }> = {}; for (const [k, c] of Object.entries(candles)) if (c && typeof c === 'object') o[k] = { bars: c.bars, change: c.change, last: c.last }; return o })
/** Desk stock tag: sector (short) and how many strategies are watching the stock. */
function stockMeta(sym: string) { const sc = sectorOf(sym); return { sector: sc ? secShort(sc) : null, n: desks.value.filter((d) => d.candidates.some((c) => c.symbol === sym)).length } }
function openStock(sym: string) { openEx({ kind: 'stock', symbol: sym, side: 'center' }, null) }
function onDesk() { wallCtl.pause(Date.now()) }

function schedule() {
  clearTimeout(pollTimer)
  const c = prov.value ? cycleOf(prov.value, now.value) : null
  const extLive = !!bell.value.ext && bell.value.ext !== 'pause'
  const ms = extLive ? 60e3 : !prov.value?.marketOpen ? 5 * 60e3 : c && c.frac >= 0.97 ? 12e3 : 45e3
  pollTimer = setTimeout(async () => { await load().catch(() => {}); schedule() }, ms)
}

/* ---------- screen ---------- */
let ro: ResizeObserver | null = null
let wake: any = null
function onVp() { vp.w = window.innerWidth; vp.h = window.innerHeight }
function measure() {
  if (!root.value) return
  W.value = root.value.clientWidth; H.value = root.value.clientHeight
}
let idleTimer: any
function poke() { idleUi.value = false; clearTimeout(idleTimer); idleTimer = setTimeout(() => (idleUi.value = true), 3500) }
async function toggleFs() { if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); else await root.value?.requestFullscreen?.().catch(() => {}) }
const onFs = () => { fs.value = !!document.fullscreenElement; measure() }
async function keepAwake() { try { wake = await (navigator as any).wakeLock?.request('screen') } catch { wake = null } }
function onVis() {
  if (document.hidden) clearTimeout(pollTimer) // the floor pauses its own rendering while hidden
  else { load().catch(() => {}).finally(schedule); keepAwake() }
}

/**
 * The loading screen (candles zigzag in) stays up until the first data is in and the room has drawn a few frames with
 * the side screens placed, so the half-built page (empty frames and outlines) is never seen. 15 s at most.
 */
const booted = ref(false)
let dataIn = false, bootTimer: ReturnType<typeof setInterval> | undefined
const bootT0 = Date.now()
/**
 * Dec 21 (Jeremy: show the loading progress, and let it finish before the floor appears): the steps the floor needs, a
 * bar that eases toward the share done and always runs to 100% before the reveal. The half-built page (the flat layout
 * while the room is still loading, empty panels) is never shown; 30 s at most.
 */
const boot = reactive({ room: false, pf: false, prov: false, prices: false })
const bootShown = ref(0)
let bootDoneAt = 0, bootRaf = 0, bootLast = 0, bootPfWait = 0
const bootTarget = () => ((boot.room ? 35 : 0) + (boot.pf ? 30 : 0) + (boot.prov ? 25 : 0) + (boot.prices ? 10 : 0)) / 100 // in whole percent: 0.35 + 0.3 + 0.25 + 0.1 is 0.9999999999999999 in floating point
const bootStep = computed(() => (!boot.room ? 'Opening the floor' : !boot.pf ? 'Portfolio' : !boot.prov ? 'Strategies and market list' : !boot.prices ? 'Prices' : 'Ready'))
function bootCheck() {
  const floorOk = floorFlat.value || glFailed.value || (!!sides9.value && (floor.value?.frames() ?? 0) > 2) || (!V9 && (floor.value?.frames() ?? 0) > 2)
  boot.room = floorOk
  const spy = candles.SPY
  if (spy && spy !== 'loading') boot.prices = true
  // the portfolio read can be slow while the hourly paper job runs: once the room and the market list are in, wait at most
  // 4 s for it and open the floor (its panels fill in when it lands)
  if (boot.room && boot.prov && !boot.pf) { bootPfWait ||= Date.now(); if (Date.now() - bootPfWait > 4000) boot.pf = true }
  const core = boot.room && boot.pf && boot.prov
  if (core && !bootDoneAt) bootDoneAt = Date.now()
  if (core && !boot.prices && Date.now() - bootDoneAt > 1500) boot.prices = true // prices are not worth waiting long for: the wall fills in as they come
  if (Date.now() - bootT0 > 30_000) { boot.room = boot.pf = boot.prov = boot.prices = true } // never stuck on the loading screen
}
function bootTick(now: number) {
  const dt = bootLast ? Math.min(0.1, (now - bootLast) / 1000) : 0
  bootLast = now
  const t = bootTarget()
  // ease toward what is done (never past it), a little faster at the end so a quick load still shows the bar finish
  bootShown.value = Math.min(t, bootShown.value + Math.max(0.004, (t - bootShown.value) * Math.min(1, dt * (t >= 1 ? 7 : 3.5))))
  if (t >= 1 && bootShown.value >= 0.999) { clearInterval(bootTimer); setTimeout(() => (booted.value = true), 220); return } // a moment for the plate and cards to paint
  bootRaf = requestAnimationFrame(bootTick)
}
onMounted(() => { bootTimer = setInterval(bootCheck, 120); bootRaf = requestAnimationFrame(bootTick) })
onBeforeUnmount(() => { clearInterval(bootTimer); cancelAnimationFrame(bootRaf) })
onMounted(async () => {
  window.addEventListener('pointerdown', unlockOnce, { passive: true })
  for (const ev of ['mousemove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, wdActivity, { passive: true })
  window.addEventListener('keydown', wdKey)
  if (route.query.details === '1') openDash() // old dashboard deep link (/?details=1) opens the details drill-down
  ro = new ResizeObserver(measure); ro.observe(root.value!)
  window.addEventListener('resize', onVp); window.visualViewport?.addEventListener('resize', onVp)
  measure()
  if (preview) (window as any).__lfFloor = floor // preview only: lets QA read the frame count and trigger a drop
  ;(window as any).__lfFrames = () => floor.value?.frames() ?? 0 // frame counter (read-only) for performance checks
  await load().catch(() => {})
  dataIn = true
  await loadSlow().catch(() => {})
  await loadBtc().catch(() => {})
  measure()
  schedule()
  slowTimer = setInterval(() => { if (!document.hidden) loadSlow().catch(() => {}) }, 5 * 60e3)
  btcTimer = setInterval(() => { if (!document.hidden) loadBtc().catch(() => {}) }, 60e3)
  verTimer = setInterval(() => { if (!document.hidden) checkVersion() }, 10_000) // new deploy → quiet reload when idle (10 s: live development)
  for (const ev of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, markInput, { passive: true })
  tickTimer = setInterval(tick, 250)
  sayTimer = setInterval(() => { lineIx.value++; if (lineIx.value % 3 === 0) lastSay.value = null }, 9000)
  document.addEventListener('visibilitychange', onVis)
  document.addEventListener('fullscreenchange', onFs)
  keepAwake(); poke()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onVp); window.visualViewport?.removeEventListener('resize', onVp)
  ro?.disconnect()
  for (const t of [pollTimer, exTimer, idleTimer, dashTimer, quietTimer]) clearTimeout(t)
  drips.cancel() // a burst cue still waiting must not play after leaving Live
  for (const t of alertTimers.values()) clearTimeout(t)
  window.removeEventListener('pointerdown', unlockOnce)
  for (const ev of ['mousemove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) window.removeEventListener(ev, wdActivity)
  window.removeEventListener('keydown', wdKey)
  clearTimeout(wdTimer)
  for (const t of [slowTimer, tickTimer, sayTimer, verTimer, btcTimer]) clearInterval(t)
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
/* phone: the whole page scrolls (no inner scrolling lists); header and footer stay put; overlays are fixed to the screen */
.lf.phone { overflow-x: hidden; overflow-y: auto; -webkit-overflow-scrolling: touch; }
.phone .lf-top { position: sticky; z-index: 10; }
/* phone: the footer pill sits in the page flow after In trades (not fixed over the list: it covered the bottom row until you scrolled to the end) */
.phone .lf-foot { position: relative; top: auto !important; bottom: auto; height: auto !important; margin: 14px 0 18px; }
.phone .lf-ex, .phone .lf-join, .phone .lf-pops, .phone .lf-dash, .phone .lf-ghost { position: fixed; }
.lf-grp { display: contents; }
.lf-cards.swipe { flex-direction: row; gap: 0; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }
.lf-cards.swipe::-webkit-scrollbar { display: none; }
.lf-cards.swipe .lf-grp { display: flex; flex-direction: column; gap: 8px; flex: 0 0 100%; scroll-snap-align: start; padding-right: 1px; }
.lf-top { position: absolute; top: 0; left: 0; right: 0; height: 52px; display: flex; align-items: center; gap: 14px; padding: 0 24px; z-index: 10; border-bottom: 1px solid rgba(28,51,36,0.7); transition: opacity .8s; }
.idleUi .lf-top { opacity: 0.45; }
.lf-brand { display: flex; align-items: center; gap: 8px; font-weight: 600; letter-spacing: -0.02em; }
.lf-live { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; }
.lf-live i { width: 6px; height: 6px; border-radius: 50%; background: #3ED67A; box-shadow: 0 0 8px #3ED67A; animation: lfpulse 2.4s ease-in-out infinite; }
.lf-bell { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; transition: border-color .6s, background .6s, color .6s, box-shadow .6s; }
.lf-bell b { font-size: 12px; letter-spacing: .02em; text-transform: none; font-weight: 600; }
.lf-bring { width: 18px; height: 18px; transform: rotate(-90deg); flex: none; }
.lf-bring circle { fill: none; stroke-width: 2.2; }
.lf-bring .tr { stroke: rgba(143,163,150,.22); }
.lf-bring .fg { stroke: currentColor; stroke-dasharray: 50.27; stroke-linecap: round; transition: stroke-dashoffset 1s linear; filter: drop-shadow(0 0 2px currentColor); }
.lf-bring .ic { fill: currentColor; stroke: none; transform: rotate(90deg); transform-origin: 10px 10px; }
.lf-bell.closed { color: #A9B8C9; border-color: rgba(120,150,190,.35); background: rgba(12,18,30,.7); box-shadow: 0 0 10px rgba(80,120,190,.14); }
.lf-bell.open { color: #CFF5DC; }
.lf-bell.soon { color: #FFD58A; border-color: rgba(255,190,80,.55); background: rgba(40,28,8,.75); box-shadow: 0 0 14px rgba(255,180,60,.3); animation: lfbellsoon 1.6s ease-in-out infinite; }
.lf-bell.rang { color: #FFE7A8; border-color: rgba(255,210,110,.8); background: rgba(60,42,8,.85); box-shadow: 0 0 22px rgba(255,200,80,.55); }
.lf-bell.rang .lf-bring { animation: lfbellring .5s ease-in-out infinite; }
/* Dec 11: glows pulse by opacity only (compositor); animating filter / box-shadow repainted every frame and stalled the floor */
@keyframes lfbellsoon { 50% { opacity: .8; } }
@keyframes lfbellring { 0%, 100% { transform: rotate(-90deg); } 25% { transform: rotate(-78deg); } 75% { transform: rotate(-102deg); } }
.lf-ext { font-style: normal; font-size: 9.5px; letter-spacing: .1em; font-weight: 600; padding: 1px 6px; border-radius: 999px; margin-left: 2px; border: 1px solid currentColor; opacity: .9; }
.lf-ext.pre { color: #9FD8FF; background: rgba(60,140,220,.14); }
.lf-ext.overnight { color: #C3B5FF; background: rgba(120,100,230,.16); }
.lf-ext.after { color: #FFC98A; background: rgba(230,150,60,.14); }
.lf-ext.pause { color: #C9D0D6; background: rgba(140,150,160,.12); }
.lf-bell.soon .lf-ext, .lf-bell.rang .lf-ext { color: inherit; background: transparent; }
.portrait .lf-bell .lf-bl { display: none; }
.portrait .lf-bell { padding: 2px 7px; }
@media (prefers-reduced-motion: reduce) { .lf-bell, .lf-bell .lf-bring, .lf-bring .fg { animation: none !important; transition: none !important; } }
.lf-tag { font-size: 11px; color: #8FA396; border: 1px solid #1C3324; border-radius: 999px; padding: 2px 8px; white-space: nowrap; }
.lf-clock { font-size: 13px; color: #8FA396; }
.lf-fs { width: 30px; height: 30px; display: grid; place-items: center; color: #8FA396; border-radius: 8px; }
.lf-fs:hover { color: #EDF5EF; background: rgba(255,255,255,.05); }
.lf-fs svg { width: 18px; height: 18px; }
.idleUi .lf-fs { opacity: 0; }
.portrait .lf-top { gap: 10px; padding: 0 14px; }
.portrait .lf-live, .portrait .lf-mood { display: none; }
.portrait .lf-tag { font-size: 10px; padding: 1px 6px; }
.lf-fi { position: absolute; top: 0; display: flex; align-items: flex-start; gap: 7px; font-size: 13px; line-height: 1.35; color: #C9D6CD; opacity: 0; will-change: transform; }
.lf-fi.market { color: #8FA396; font-size: 12px; }
.lf-fi span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.lf-fi.hang { color: #EDF5EF; }
.lf-fi.hang .lf-chip { box-shadow: 0 0 0 1px rgba(62,214,122,.6), 0 0 14px rgba(62,214,122,.35); }
.lf-dir { flex: none; width: 9px; height: 9px; margin-top: 4px; } .lf-dir.bullish { fill: #3ED67A; } .lf-dir.bearish { fill: #E8A0A8; }
.lf-lane { position: absolute; z-index: 3; display: flex; flex-direction: column; transition: opacity .8s ease; }
.lf-lane.quiet { opacity: 0; pointer-events: none; }
.lf-lane h2 { height: 18px; line-height: 18px; white-space: nowrap; margin-top: 0; font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: #8FA396; margin-bottom: 12px; }
.lf-ttools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: -4px 0 10px; }
.lf-ttool { flex: 1 1 92px; min-width: 0; margin: 0; }
.lf-ttools select, .lf-tdir { height: 32px; border-radius: 8px; border: 1px solid rgba(62,214,122,.28); background: rgba(5,15,9,.85); color: #CFE3D5; font-size: 11px; font-weight: 600; padding: 0 8px; }
.lf-ttools select { width: 100%; min-width: 0; }
.lf-tdir { flex: none; width: 32px; padding: 0; line-height: 32px; text-align: center; color: #EDF5EF; }
.lf-tdir:hover, .lf-ttools select:hover, .lf-ttools select:focus { border-color: rgba(110,231,160,.55); outline: none; }
.lf-vh { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
.lf-tempty { margin: 8px 2px 0; font-size: 11px; }
.phone .lf-ttools select, .phone .lf-tdir { height: 36px; font-size: 12px; }
.phone .lf-tdir { width: 36px; line-height: 36px; }
.lf-cards { display: flex; flex-direction: column; gap: 8px; }
.lf.r10:not(.phone) .lf-cards { user-select: none; -webkit-user-select: none; } /* Dec 14: a mouse drag pages the list, it does not select text */
.lf.v9 .lf-lane { border-radius: calc(4 * var(--u)); }
/* v9 side-wall screens (Dec 9, Jeremy t2907u): 3x3 cards per page, rows stretched to fill the wall screen, bigger type. */
.lf.v9 .lf-lane { padding: calc(10 * var(--u)) calc(18 * var(--u)) calc(10 * var(--u)); overflow: hidden; }
.lf-lhead { display: contents; }
.lf.v9 .lf-lane h2 { font-size: calc(15 * var(--u)); height: calc(22 * var(--u)); line-height: calc(22 * var(--u)); margin-bottom: calc(8 * var(--u)); }
.lf.v9 .lf-tgt { width: calc(20 * var(--u)); height: calc(20 * var(--u)); flex: none; margin-left: calc(2 * var(--u)); filter: drop-shadow(0 0 calc(3 * var(--u)) rgba(143,211,255,.6)); }
/* In trades: title + sort/filter controls sit on the near (right) side of the wall, title at the near edge */
.lf.v9 .lf-lhead { display: flex; flex-direction: row-reverse; align-items: center; gap: calc(14 * var(--u)); margin-bottom: calc(8 * var(--u)); }
.lf.v9 .lf-lhead h2 { margin: 0; flex: none; }
.lf.v9 .lf-lhead h2::after { display: none; }
.lf.v9 .lf-ttools { max-width: none; flex-wrap: nowrap; margin: 0; gap: calc(6 * var(--u)); }
.lf.v9 .lf-ttools select, .lf.v9 .lf-tdir { height: calc(26 * var(--u)); font-size: calc(13 * var(--u)); line-height: calc(26 * var(--u)); }
.lf.v9 .lf-tdir { width: calc(26 * var(--u)); line-height: calc(24 * var(--u)); }
.lf.v9 .lf-ttools .lf-ttool { flex: 0 1 calc(150 * var(--u)); }
.lf.v9 .lf-cards { --c-near: 1fr; --c-mid: 1.35fr; --c-far: 1.9fr; flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: var(--c-near) var(--c-mid) var(--c-far); grid-template-rows: repeat(3, minmax(0, 1fr)); gap: calc(8 * var(--u)) calc(10 * var(--u)); overflow: hidden; }
.lf.v9 .lf-cards > .lf-grp { grid-column: 1 / -1; grid-row: 1 / -1; display: grid; grid-template-columns: var(--c-near) var(--c-mid) var(--c-far); grid-template-rows: repeat(3, minmax(0, 1fr)); gap: calc(8 * var(--u)) calc(10 * var(--u)); }
.lf.v9 [data-testid=live-trades] .lf-cards { grid-template-columns: var(--c-far) var(--c-mid) var(--c-near); }
.lf.v9 .lf-wc, .lf.v9 .lf-tc, .lf.v9 .lf-slot { height: auto; min-height: 0; }
.lf.v9 .lf-dots { margin-top: calc(4 * var(--u)); }
.lf.v9 .lf-lane .lc-head b { font-size: calc(20 * var(--u)); }
.lf.v9 .lf-lane .lc-sub { font-size: calc(14 * var(--u)); }
.lf.v9 .lf-lane .lc-main { font-size: calc(20 * var(--u)); font-weight: 600; }
.lf.v9 .lf-lane .lc-sec { font-size: calc(14 * var(--u)); }
.lf.v9 .lf-lane .lc-spark { width: calc(110 * var(--u)); height: calc(44 * var(--u)); }
.lf.v9 .lf-lane .lf-sx, .lf.v9 .lf-lane .lf-tf, .lf.v9 .lf-lane .lf-met, .lf.v9 .lf-lane .lf-earn, .lf.v9 .lf-lane .lf-skep { font-size: calc(12 * var(--u)); }
.lf.v9 .lf-lane .lf-tpx { font-size: calc(14 * var(--u)); }


/* v9 side-wall cards (Dec 9, Jeremy t2908u): card content scaled to fill the card (container units), deeper columns
   wider and with bigger type to offset the wall's perspective. 3x3 and paging unchanged. */
.lf.v9 .lf-lane .lf-wc, .lf.v9 .lf-lane .lf-tc { container-type: size; padding: 0 calc(16 * var(--u)); border-radius: calc(10 * var(--u)); --k: 1; }
.lf.v9 .lf-lane :deep(.lc) {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: 'id num' 'spark spark'; column-gap: calc(12 * var(--u)); row-gap: calc(4 * var(--u)); align-items: start;
  width: 100%; height: 100%; padding: calc(8 * var(--u)) 0 calc(8 * var(--u)); box-sizing: border-box;
}
.lf.v9 .lf-lane :deep(.lc-id) { grid-area: id; align-self: start; }
.lf.v9 .lf-lane :deep(.lc-num) { grid-area: num; align-self: start; }
.lf.v9 .lf-lane :deep(.lc-spark) { grid-area: spark; width: 100% !important; height: 100% !important; min-height: 0; align-self: stretch; overflow: hidden; }
.lf.v9 .lf-lane :deep(.lc-head) { font-size: min(calc(var(--k) * 36cqh), 14cqw); line-height: 1; height: 1em; display: flex; flex-wrap: wrap; align-items: baseline; column-gap: .22em; overflow: hidden; text-overflow: clip; }
.lf.v9 .lf-lane :deep(.lc-head) > * { flex: none; margin: 0; }
.lf.v9 .lf-lane :deep(.lc-head) b { font-size: 1em; }
.lf.v9 .lf-lane :deep(.lc-sub) { font-size: calc(min(var(--k), 1.1) * 18cqh); line-height: 1.15; margin-top: calc(3 * var(--u)); }
.lf.v9 .lf-lane :deep(.lc-id), .lf.v9 .lf-lane :deep(.lc-num) { overflow: hidden; min-width: 0; }
.lf.v9 .lf-lane :deep(.lc-main) { font-size: min(calc(var(--k) * 32cqh), 12cqw); font-weight: 700; line-height: 1.05; }
.lf.v9 .lf-lane :deep(.lc-sec) { font-size: calc(var(--k) * 17cqh); line-height: 1.15; margin-top: calc(2 * var(--u)); }
.lf.v9 .lf-lane .lf-sx, .lf.v9 .lf-lane .lf-tf, .lf.v9 .lf-lane .lf-met, .lf.v9 .lf-lane .lf-earn, .lf.v9 .lf-lane .lf-skep { font-size: calc(var(--k) * 13cqh); line-height: 1.25; margin-left: 0; padding: 0 .4em; vertical-align: baseline; }
.lf.v9 .lf-lane .lf-tpx { font-size: calc(var(--k) * 16cqh); }
/* depth per column: left wall (Potential Buys) gets deeper to the right; right wall (In Trades) deeper to the left */
.lf.v9 [data-testid=live-waiting] .lf-grp > :nth-child(3n+1) { --k: 1; }
.lf.v9 [data-testid=live-waiting] .lf-grp > :nth-child(3n+2) { --k: 1.15; }
.lf.v9 [data-testid=live-waiting] .lf-grp > :nth-child(3n) { --k: 1.35; }
.lf.v9 [data-testid=live-trades] .lf-cards > :nth-child(3n+1) { --k: 1.35; }
.lf.v9 [data-testid=live-trades] .lf-cards > :nth-child(3n+2) { --k: 1.15; }
.lf.v9 [data-testid=live-trades] .lf-cards > :nth-child(3n) { --k: 1; }
/* far columns: drop the secondary sub line (company / strategy) rather than shrink it */
.lf.v9 [data-testid=live-waiting] .lf-grp > :nth-child(3n) :deep(.lc-sub),
.lf.v9 [data-testid=live-trades] .lf-cards > :nth-child(3n+1) :deep(.lc-sub) { display: none; }

/* v10 (Dec 11 test): taller side screens, 2 columns x 3 rows; the far column a bit bigger for the wall's perspective */
.lf.v9.r10 .lf-cards, .lf.v9.r10 .lf-cards > .lf-grp { grid-template-columns: var(--c-near) var(--c-far); --c-far: 1.25fr; }
.lf.v9.r10 [data-testid=live-trades] .lf-cards { grid-template-columns: var(--c-far) var(--c-near); }
/* v11 (Dec 21): the curved EXDAP floor. The wings sit on the LED wall (gentler angle than the v10 side screens): 2x4 cards,
   a lighter near/far compensation; the panels are lit areas of one dark wall (thin green edge, no frame) */
.lf.v9.r11 .lf-cards, .lf.v9.r11 .lf-cards > .lf-grp { --c-far: 1.06fr; }
/* v11c: the wings on the curved glass: the lane is an invisible unrolled layout; its frame is drawn curved (curve.ts) */
.lf.v9.r11 .lf-lane.cv-on { background: none; border-color: transparent; box-shadow: none; overflow: visible; }
.lf.v9.r11 .lf-lane.cv-on .lf-cards, .lf.v9.r11 .lf-lane.cv-on .lf-cards > .lf-grp { --c-far: 1fr; }
.lf.v9.r10.r11 .lf-lane.cv-on .lf-ttools { display: flex; }
.lf.v9.r11 .lf-lane.cv-on .lf-lhead { flex-direction: column; align-items: stretch; gap: calc(6 * var(--u)); }
.lf.v9.r11 .lf-lane.cv-on .lf-lhead h2 { text-align: right; }
.lf.r11 .cv-on .lf-wc.hit { animation-name: lfhitglow; }
.lf.r11 .cv-on .lf-wc, .lf.r11 .cv-on .lf-tc, .lf.r11 .cv-on .lf-slot { animation: cvpagein .4s ease-out; } /* a page turn on the glass: each card fades in (the page container has no transition here) */
.lf.r11 .cv-on .lf-wc.hit { animation: lfhitglow .9s ease-out; }
@keyframes cvpagein { from { opacity: 0; } to { opacity: 1; } }
.lf .lf-cards.pgc-leave-active { display: none !important; } /* a scale pulse would replace the card's place on the glass: glow instead */
@keyframes lfhitglow { 0%, 100% { box-shadow: 0 0 0 rgba(62,214,122,0); } 25% { box-shadow: 0 0 calc(18 * var(--u)) rgba(62,214,122,.55); } }
.lf.r11 { background: #040605; }
.lf.r11 .lf-top { background: linear-gradient(180deg, rgba(10,9,8,.97), rgba(6,6,5,.93)); border-bottom-color: rgba(214,160,100,.2); }
.lf.r11 .lf-lane { background: linear-gradient(180deg, rgba(8,24,15,.74), rgba(4,13,8,.84)); border: 1px solid rgba(92,255,152,.22); box-shadow: inset 0 0 calc(28 * var(--u)) rgba(31,166,78,.07); border-radius: calc(10 * var(--u)); }
.lf.r11 .lf-lane h2 { color: #C9D6CD; }
/* v11b: the strategy readout drawn straight onto the console desk's black glass (no box, no border, no glow); em units from the desk */
.lf.r11 .lf-foot { align-items: stretch; justify-content: stretch; }
.lf.r11 .lf-now { width: 100%; height: 100%; max-width: none; box-sizing: border-box; gap: 1.5em; padding: 0 .6em; border: none; border-radius: 0; background: none; box-shadow: none; overflow: visible; cursor: pointer; }
.lf.r11 .lf-now:focus-visible { outline: 1px solid rgba(214,160,100,.5); outline-offset: .2em; }
.lf.r11 .lf-now .bar { display: none; }
.lf.r11 .lf-now .who .lbl { font-size: .68em; letter-spacing: .14em; text-transform: uppercase; color: #B9A58C; display: flex; align-items: center; gap: .45em; }
.lf.r11 .lf-now .who .lbl i { width: .55em; height: .55em; border-radius: 50%; background: var(--sc); box-shadow: 0 0 .5em var(--sc); }
.lf.r11 .lf-now .who b { font-size: 1.35em; letter-spacing: .02em; text-transform: uppercase; text-shadow: 0 0 .6em rgba(237,245,239,.12); }
.lf.r11 .lf-now .who span.long { display: none; }
.lf.r11 .lf-now .who { flex: none; min-width: 7em; }
.lf.r11 .lf-now .kv { flex: none; align-items: flex-start; white-space: nowrap; }
.lf.r11 .lf-now .kv span { font-size: .68em; letter-spacing: .14em; color: #B9A58C; white-space: nowrap; }
.lf.r11 .lf-now .who b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 12em; }
.lf.r11 .lf-now .kv b { font-size: 1.35em; color: #EDF5EF; } .lf.r11 .lf-now .kv b small { font-size: .62em; color: #B9A58C; }
.lf.r11 .lf-now .up { color: #3ED67A; } .lf.r11 .lf-now .down { color: #FDA4AF; }
.lf.r11 .lf-now .kv.idle b { font-size: 1.1em; color: #C9BBA6; }
.lf.r11 .lf-now .kv.st b { text-transform: uppercase; letter-spacing: .04em; display: inline-flex; align-items: center; gap: .4em; }
.lf.r11 .lf-now .kv.st b::after { content: ''; width: .45em; height: .45em; border-radius: 50%; background: currentColor; box-shadow: 0 0 .5em currentColor; }
.lf.r11 .lf-now .kv.st b.act { color: #3ED67A; } .lf.r11 .lf-now .kv.st b.idle { color: #C9BBA6; }
.lf.r11 .lf-now .dots { gap: .4em; margin-left: auto; } .lf.r11 .lf-now .dots i { width: .45em; height: .45em; }
.lf.r11 :deep(.lf-btc) { border-color: rgba(214,160,100,.16); }
.lf.v9.r10 [data-testid=live-waiting] .lf-grp > :nth-child(2n+1) { --k: 1; }
.lf.v9.r10 [data-testid=live-waiting] .lf-grp > :nth-child(2n) { --k: 1.1; }
.lf.v9.r10 [data-testid=live-trades] .lf-cards > :nth-child(2n+1) { --k: 1.1; }
.lf.v9.r10 [data-testid=live-trades] .lf-cards > :nth-child(2n) { --k: 1; }
.lf.v9.r10 .lf-lane .lf-grp > * :deep(.lc-sub), .lf.v9.r10 .lf-lane .lf-cards > * :deep(.lc-sub) { display: block; }

/* v10 test: no sort/filter on In Trades (more room for the cards) */
.lf.v9.r10 .lf-ttools { display: none; }
.lf.v9.r10 .lf-lane h2 { font-size: calc(24 * var(--u)); height: calc(34 * var(--u)); line-height: calc(34 * var(--u)); margin-bottom: calc(12 * var(--u)); letter-spacing: .12em; }
.lf.v9.r10 .lf-lane h2 .muted { font-size: .8em; margin-left: .35em; }
.lf.v9.r10 .lf-lane .lf-tpx { display: none; } /* In Trades: % and $ · R carry the card; the last price is on the half ticker */
.lf-lane .lf-sline { display: flex; align-items: center; gap: .35em; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lf-lane .lf-sline .co { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.lf-lane .lf-sline b { flex: none; font-weight: 600; color: #C9D6CD; }
.lf-lane .lf-sdot { flex: none; width: .6em; height: .6em; border-radius: 50%; box-shadow: 0 0 .35em currentColor; }
.lf.v9.r10 .lf-lane .lf-wc, .lf.v9.r10 .lf-lane .lf-tc { padding: calc(12 * var(--u)) calc(22 * var(--u)) calc(14 * var(--u)); overflow: hidden; background: linear-gradient(180deg, rgba(16,31,21,.92), rgba(7,17,10,.92)); }
.lf.v9.r10 .lf-lane :deep(.lc) { padding: calc(12 * var(--u)) calc(22 * var(--u)) calc(14 * var(--u)); grid-template-rows: auto 1fr; } /* the card is the .lc: its padding sets the inner margin */
.lf.v9.r10 .lf-lane :deep(.lc-head) { font-size: min(calc(var(--k) * 24cqh), 10cqw); }
.lf.v9.r10 .lf-lane :deep(.lc-main) { font-size: min(calc(var(--k) * 21cqh), 9cqw); }
.lf.v9.r10 .lf-lane :deep(.lc-sub) { font-size: calc(min(var(--k), 1.1) * 13cqh); margin-top: calc(5 * var(--u)); }
.lf.v9.r10 .lf-lane :deep(.lc-sec) { font-size: calc(var(--k) * 13cqh); margin-top: calc(4 * var(--u)); }
.lf.v9.r10 .lf-lane :deep(.lc-id), .lf.v9.r10 .lf-lane :deep(.lc-num) { text-shadow: 0 1px 6px rgba(3,8,5,.9); }
.lf.v9.r10 .lf-lane .lf-rw { left: calc(22 * var(--u)); right: calc(22 * var(--u)); z-index: 1; }
.lf.v9.r10 .lf-tgt { width: calc(26 * var(--u)); height: calc(26 * var(--u)); }
/* v10: the footer names the strategy passing the middle of the half ticker */
.lf-now { position: relative; display: flex; align-items: center; gap: 28px; padding: 8px 22px 8px 0; border-radius: 12px; border: 1px solid #1C3324; background: rgba(8,20,13,.9); box-shadow: 0 0 22px rgba(0,0,0,.35); overflow: hidden; max-width: 94vw; transition: border-color .6s; }
.lf-now .bar { align-self: stretch; width: 6px; background: var(--sc); box-shadow: 0 0 12px var(--sc); }
.lf-now .who { display: flex; flex-direction: column; min-width: 0; }
.lf-now .who b { font-size: 20px; font-weight: 700; color: #EDF5EF; line-height: 1.1; white-space: nowrap; }
.lf-now .who span { font-size: 12px; color: #8FA396; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 260px; }
.lf-now .kv { display: flex; flex-direction: column; align-items: flex-end; }
.lf-now .kv span { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #8FA396; }
.lf-now .kv b { font-size: 20px; font-weight: 700; color: #EDF5EF; line-height: 1.15; }
.lf-now .kv b small { font-size: 13px; font-weight: 500; color: #8FA396; }
.lf-now .up { color: #3ED67A; } .lf-now .down { color: #FDA4AF; }
.lf-now .dots { display: flex; gap: 5px; align-items: center; }
.lf-now .dots i { width: 7px; height: 7px; border-radius: 50%; opacity: .3; transition: opacity .4s, transform .4s; }
.lf-now .dots i.idle { opacity: .14; }
.lf-now .dots i.on { opacity: 1; transform: scale(1.35); box-shadow: 0 0 8px currentColor; }
.lf-now .kv.idle b { font-size: 17px; font-weight: 600; color: #A9C7B4; }
.lf-bcard.gap { cursor: default; pointer-events: none; }
/* v10 test (Dec 11): the half ticker across the room. Sizes in em (font-size = band height / 9). */
.lf { touch-action: pan-x pan-y; } /* Dec 12: no browser pinch zoom on the floor */
.lf.r10:not(.phone) { touch-action: none; } /* tablet v10: our own one-finger swipes and two-finger zoom and pan (a scrolling panel inside sets its own) */
.lf-bcard { touch-action: none; user-select: none; -webkit-user-select: none; } /* Dec 14: a mouse drag moves the rail, it does not select text */
.lf-band { position: absolute; z-index: 4; pointer-events: none; transform-style: preserve-3d; } /* preserve-3d: the cards depth-sort (no overflow clip, which would flatten them) */
.lf-band > * { position: absolute; left: var(--ox); top: var(--oy); height: var(--bh); box-sizing: border-box; backface-visibility: hidden; transform-origin: 0 0; } /* origin at the corner: the -50% then centres the card on the arc */
.lf-bseg { background: linear-gradient(180deg, rgba(10,18,14,.96), rgba(3,7,5,.98)); border-top: 1px solid rgba(92,255,152,.35); border-bottom: 1px solid rgba(92,255,152,.18); }
.lfload-leave-active { transition: opacity .6s ease; } .lfload-leave-to { opacity: 0; }
.lf-bcard { pointer-events: auto; will-change: transform; cursor: pointer; visibility: hidden; }
.lf-bcard.sel { outline: 2px solid rgba(141,255,184,.85); outline-offset: -2px; box-shadow: 0 0 1.2em rgba(92,255,152,.45); } /* user mode: the band card that was tapped (the band holds) */

/* chips / dots / selects not covered above, in lane units (the lane is laid out at screen size, so every px here scales by --u) */
.lf.v9 .lf-lane .lf-ttools select, .lf.v9 .lf-lane .lf-tdir { padding: 0 calc(8 * var(--u)); border-radius: calc(7 * var(--u)); }
.lf.v9 .lf-lane .lf-tdir { padding: 0; }
.lf.v9 .lf-lane .lf-sd { gap: calc(3 * var(--u)); margin: 0; } .lf.v9 .lf-lane .lf-sd i { width: calc(7 * var(--u)); height: calc(7 * var(--u)); }
.lf.v9 .lf-lane .lf-ok { width: 1em; height: 1em; margin: 0; }
.lf.v9 .lf-lane .lf-skep { gap: .25em; } .lf.v9 .lf-lane .lf-skep svg { width: .8em; height: .8em; }
.lf.v9 .lf-lane .lf-dots { gap: calc(6 * var(--u)); } .lf.v9 .lf-lane .lf-dots button { width: calc(8 * var(--u)); height: calc(8 * var(--u)); }
.lf.v9 .lf-lane .lf-tempty { margin: calc(8 * var(--u)) 0 0; font-size: calc(13 * var(--u)); }
.lf.v9 .lf-lane::before { display: none; }
.lf-wc, .lf-tc { position: relative; height: 62px; background: rgba(16,31,21,.82); border: 1px solid #1C3324; border-radius: 14px; transition: opacity .6s, box-shadow .6s, border-color .6s; }
.portrait .lf-wc, .portrait .lf-tc { height: 50px; border-radius: 12px; }
.lf-wc { padding: 0 12px; }
.lf-wc.pinned { border-color: rgba(62,214,122,.28); }
.lf-wc.incoming, .lf-tc.incoming { opacity: .2; }
.lf-wc.hit { box-shadow: 0 0 0 1px rgba(62,214,122,.65), 0 0 22px rgba(31,166,78,.35); animation: lfhit 1.1s cubic-bezier(.2,.8,.2,1); }
.lf-sd { display: inline-flex; gap: 3px; margin-left: 6px; vertical-align: 1px; } .lf-sd i { width: 6px; height: 6px; border-radius: 99px; box-shadow: 0 0 0 1px rgba(0,0,0,.4); }
.lf-tf { margin-left: 6px; font-size: 9px; font-weight: 700; letter-spacing: .06em; padding: 1px 4px; border-radius: 4px; background: rgba(255,255,255,.06); color: #8FA396; vertical-align: 2px; }
.lf-met { margin-left: 6px; font-size: 9.5px; font-weight: 600; color: #8FA396; letter-spacing: .02em; vertical-align: 1px; }
.lf-ok { display: inline; width: 12px; height: 12px; margin-left: 4px; fill: none; stroke: #3ED67A; stroke-width: 2; vertical-align: -1px; }
.lf-tc { padding: 0 12px; font-size: 13px; }
.lf-tc.control { opacity: .62; } /* shadow benchmark rows: muted, after the real trades */
.lf-tpx { margin-left: 6px; font-size: 11px; color: #8FA396; }
.lf-tc.pending { opacity: .62; } /* daily order waiting for the open: muted, no P&L */
.lf-tc .lf-pend { white-space: nowrap; }
.lf-tc .up { color: #3ED67A; } .lf-tc .down { color: #FDA4AF; }
.portrait .lf-tc .lf-tpx { display: none; }
.lf-slot { height: 62px; border: 1px dashed rgba(28,51,36,.95); border-radius: 14px; transition: box-shadow .6s, border-color .6s; }
.portrait .lf-slot { height: 50px; }
.lf-slot.glow { border-color: rgba(62,214,122,.6); box-shadow: 0 0 18px rgba(31,166,78,.3); }
.lf-dots { display: flex; gap: 5px; justify-content: center; margin-top: 10px; }
.lf-dots button { width: 7px; height: 7px; border-radius: 50%; background: rgba(255,255,255,.15); transition: background .6s; padding: 0; }
.lf-dots button:hover { background: rgba(237,245,239,.45); }
.lf-dots button.on { background: rgba(237,245,239,.75); }
.lf-wc.hasdrop :deep(.lc-num) { align-self: flex-end; margin-bottom: 6px; }
.lf-tc.hasdrop { padding-left: 34px; }
/* card news water: the svg's top edge sits exactly on the card's inner top edge */
.lf-wc :deep(.lf-nd) { right: 14px; } /* Potential buys: top right */
.lf-tc :deep(.lf-nd) { left: 0; }  /* trades: top left (mirrored: the drop forms near the left corner) */
.lf-tc :deep(.lf-nd svg) { transform: scaleX(-1); }
.lf-foot { position: absolute; left: 0; right: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; z-index: 2; }
.lf.r10 .lf-foot { z-index: 6; pointer-events: none; } .lf.r10 .lf-foot > * { pointer-events: auto; } /* v10: the readout sits in front of the half ticker */
.lf-say { font-size: 15px; color: #8FA396; letter-spacing: .01em; text-align: center; padding: 0 16px; }
.portrait .lf-say { font-size: 13px; }
.portrait .lf-enable { display: none; }
.portrait .lf-snd { right: -40px; }
.lf-enable { white-space: nowrap; font-size: 12px; padding: 4px 10px; border-radius: 999px; color: #3ED67A; background: rgba(62,214,122,.08); border: 1px solid rgba(62,214,122,.25); }
.lf-sndw { position: relative; }
.lf-tap { cursor: pointer; }
.lf-tap:hover, .lf-tap:focus-visible { border-color: var(--sc); outline: none; }
.lf-panelb { position: fixed; inset: 0; z-index: 55; background: rgba(3, 8, 5, .55); display: flex; justify-content: center; align-items: flex-start; padding: 14px; overflow: hidden; }
.lf-panel { width: min(1500px, 100%); height: calc(100vh - 28px); overflow-y: auto; background: #07110A; border: 1px solid #1C3324; border-radius: 18px; padding: 16px 20px 28px; box-shadow: 0 24px 70px rgba(0, 0, 0, .55); }
@media (max-width: 640px) { .lf-panelb { padding: 0; } .lf-panel { height: 100vh; border-radius: 0; padding: 12px; } }
.lf-helpb { position: fixed; inset: 0; z-index: 90; background: rgba(3, 8, 5, .6); display: flex; align-items: center; justify-content: center; padding: 16px; }
.lf-helpp { position: relative; width: min(880px, 100%); max-height: calc(100vh - 32px); overflow-y: auto; background: #0B1810; border: 1px solid #1C3324; border-radius: 16px; padding: 14px; box-shadow: 0 20px 60px rgba(0, 0, 0, .5); }
.lf-helpx { position: absolute; right: 12px; top: 10px; z-index: 1; width: 30px; height: 30px; border-radius: 9px; border: 1px solid #1C3324; color: #C9D6CD; background: #0B1810; }
.lf-helpx:hover, .lf-helpx:focus-visible { border-color: #1FA64E; outline: none; }
.lf-fs.on { color: #3ED67A; }
.lf-snd { position: absolute; right: 0; top: 38px; z-index: 12; width: 250px; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 14px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 40px rgba(0,0,0,.5); font-size: 13px; }
.lf-snd input[type=range] { flex: 1; accent-color: #3ED67A; }
.lf-snd input[type=checkbox] { accent-color: #3ED67A; }
.lf-tb { font-size: 11px; padding: 3px 8px; border-radius: 8px; background: rgba(255,255,255,.05); color: #C9D6CD; } .lf-tb:hover { background: rgba(255,255,255,.1); }
.lf-pops { position: absolute; z-index: 8; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
.lf-pop { pointer-events: auto; position: relative; overflow: hidden; padding: 12px 14px 14px; border-radius: 14px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 44px rgba(0,0,0,.5); display: flex; flex-direction: column; gap: 8px; }
.lf-pop.win { border-color: rgba(62,214,122,.35); } .lf-pop.loss { border-color: rgba(253,164,175,.3); }
.lf-pop-enter-active, .lf-pop-leave-active { transition: transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s; }
.lf-pop-leave-active { pointer-events: none; }
.lf-pop-enter-from { transform: translateY(-14px) scale(.96); opacity: 0; } .lf-pop-leave-to { opacity: 0; transform: scale(.96); }
.lf-pk { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #8FA396; }
.lf-test { font-size: 10px; font-weight: 700; letter-spacing: .1em; padding: 1px 6px; border-radius: 5px; color: #FCD34D; background: rgba(245,158,11,.12); }
.lf-pg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.lf-pg div { display: flex; flex-direction: column; } .lf-pg span { font-size: 11px; color: #8FA396; }
.lf-pbar { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: rgba(62,214,122,.45); transform-origin: left; animation: lf-pbar linear forwards; }
@keyframes lf-pbar { to { transform: scaleX(0); } }
.lf-pmore { pointer-events: none; text-align: center; font-size: 12px; color: #8FA396; }
@media (prefers-reduced-motion: reduce) { .lf-pbar { animation: none; } .lf-pop-enter-active, .lf-pop-leave-active { transition: opacity .2s; } }
.lf-navw { position: relative; flex: none; }
.lf-brand { flex: none; } /* phones: the header overflows; the menu button must never shrink to nothing */
/* phones (Dec 14): the header wraps to two lines instead of running off the screen; index moves and the clock are on the
   Market sheet and the phone itself; Stocks / Crypto moved into the menu */
.phone .lf-top { height: auto; min-height: 52px; flex-wrap: wrap; row-gap: 6px; padding-top: 7px; padding-bottom: 7px; }
.phone .lf-idx, .phone .lf-clock, .phone .lf-vs, .phone .lf-p3 { display: none; }
.phone .lf-hk { margin-left: auto; }
.lf-tabbar { position: fixed; left: 10px; right: 10px; bottom: calc(10px + env(safe-area-inset-bottom)); z-index: 40; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 5px; border-radius: 16px; border: 1px solid #1C3324; background: rgba(8, 20, 13, .94); box-shadow: 0 10px 30px rgba(0, 0, 0, .45); backdrop-filter: blur(8px); }
.lf-tabbar button { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 0 5px; border-radius: 11px; font-size: 11.5px; font-weight: 600; color: #C9D6CD; }
.lf-tabbar button:active, .lf-tabbar button:focus-visible { background: rgba(31, 166, 78, .14); color: #EDF5EF; outline: none; }
.lf-tabbar svg { width: 20px; height: 20px; fill: none; stroke: #3ED67A; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.phone { padding-bottom: 76px; }
.lf-brand { cursor: pointer; }
.lf-caret { width: 12px; height: 12px; fill: none; stroke: #8FA396; stroke-width: 1.6; }
.lf-nav { position: absolute; left: 0; top: 40px; z-index: 12; min-width: 190px; display: flex; flex-direction: column; padding: 6px; border-radius: 12px; background: #0C1810; border: 1px solid #1C3324; box-shadow: 0 16px 40px rgba(0,0,0,.5); }
.lf-nav a, .lf-nav button { text-align: left; padding: 7px 10px; border-radius: 8px; font-size: 13px; color: #C9D6CD; } .lf-nav a:hover, .lf-nav button:hover { background: rgba(255,255,255,.06); color: #EDF5EF; }
.lf-hk { display: flex; align-items: baseline; gap: 8px; font-size: 14px; cursor: pointer; } .lf-hk small { font-size: 11px; }
.up { color: #3ED67A; } .down { color: #FDA4AF; }
.lf-sx { font-style: normal; font-size: 9.5px; font-weight: 600; letter-spacing: .03em; padding: 1px 6px; margin-left: 6px; border-radius: 5px; background: rgba(255,255,255,.05); color: #8FA396; vertical-align: 1px; white-space: nowrap; }
.lf-earn { font-style: normal; font-size: 9.5px; font-weight: 700; letter-spacing: .03em; padding: 1px 5px; margin-left: 6px; border-radius: 5px; color: #F7C948; background: rgba(247,201,72,.09); box-shadow: inset 0 0 0 1px rgba(247,201,72,.28); vertical-align: 1px; white-space: nowrap; }
.lf-earn.soon { color: #FFE9A3; background: rgba(247,201,72,.16); box-shadow: inset 0 0 0 1px rgba(255,233,163,.6), 0 0 6px rgba(255,200,60,.3); animation: earnGlow 2.8s ease-in-out infinite; }
@keyframes earnGlow { 0%, 100% { opacity: .8; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .lf-earn.soon { animation: none; } }
/* Hot hand flame (CC-31, display only): the open trade furthest along its runway, from +0.5R */
.lf-hot { font-style: normal; font-size: 9.5px; font-weight: 700; letter-spacing: .03em; padding: 1px 5px 1px 4px; margin-left: 6px; border-radius: 5px; vertical-align: 1px; white-space: nowrap; display: inline-flex; align-items: center; gap: 3px; color: #FFB45C; background: linear-gradient(180deg, rgba(255,140,40,.16), rgba(255,80,40,.08)); box-shadow: inset 0 0 0 1px rgba(255,150,60,.35); cursor: help; }
.lf-hot svg { width: 9px; height: 10px; fill: #FF9A3C; filter: drop-shadow(0 0 3px rgba(255,140,40,.8)); transform-origin: 50% 90%; animation: hotFlick 1.6s ease-in-out infinite; }
@keyframes hotFlick { 0%, 100% { transform: scale(1, 1); opacity: .95; } 30% { transform: scale(.94, 1.08); opacity: 1; } 60% { transform: scale(1.04, .95); opacity: .88; } }
@media (prefers-reduced-motion: reduce) { .lf-hot svg { animation: none; } }
/* R runway (CC-31, display only): stop (-1R) at the left, entry tick, target (or +1R) at the right, dot = price */
.lf-rw { position: absolute; left: 12px; right: 12px; bottom: 3px; height: 9px; display: block; font-style: normal; cursor: help; --p: .5; --e: .5; }
.lf-rw::before { content: ''; position: absolute; left: 0; right: 0; top: 4px; height: 2px; border-radius: 2px; background: linear-gradient(90deg, rgba(253,164,175,.42) 0, rgba(253,164,175,.10) calc(var(--e) * 100%), rgba(62,214,122,.10) calc(var(--e) * 100%), rgba(62,214,122,.30) 100%); }
.lf-rw.tgt::before { background: linear-gradient(90deg, rgba(253,164,175,.42) 0, rgba(253,164,175,.10) calc(var(--e) * 100%), rgba(62,214,122,.10) calc(var(--e) * 100%), rgba(62,214,122,.55) 100%); }
.lf-rw::after { content: ''; position: absolute; left: calc(var(--e) * 100%); top: 2px; width: 1px; height: 6px; background: rgba(237,245,239,.45); }
.lf-rw b { position: absolute; top: 2px; left: calc(var(--p) * 100% - 3px); width: 6px; height: 6px; border-radius: 50%; background: #8FA396; transition: left .8s ease; }
.lf-rw.up b { background: #3ED67A; box-shadow: 0 0 6px rgba(62,214,122,.75); }
.lf-rw.down b { background: #FDA4AF; box-shadow: 0 0 6px rgba(253,164,175,.6); }
.portrait .lf-rw { left: 10px; right: 10px; bottom: 1px; }
@media (prefers-reduced-motion: reduce) { .lf-rw b { transition: none; } }
.lf-skep { font-style: normal; font-size: 9.5px; font-weight: 700; letter-spacing: .03em; padding: 1px 5px 1px 4px; margin-left: 6px; border-radius: 5px; vertical-align: 1px; white-space: nowrap; display: inline-flex; align-items: center; gap: 3px; }
.lf-skep svg { width: 9px; height: 9px; fill: currentColor; opacity: .85; }
.lf-skep.veto { color: #FF8A8A; background: rgba(255,92,92,.10); box-shadow: inset 0 0 0 1px rgba(255,92,92,.35); }
.lf-skep.reduce { color: #F5B85C; background: rgba(245,166,35,.09); box-shadow: inset 0 0 0 1px rgba(245,166,35,.30); }
.lf-skep.shadow { background: transparent; box-shadow: none; outline: 1px dashed currentColor; outline-offset: -1px; opacity: .8; }
.lf-sx.up { color: #6EE7A0; background: rgba(62,214,122,.08); } .lf-sx.down { color: #F2B8BF; background: rgba(232,160,168,.08); }
.lf-fi.bullish, .lf-fi.bearish { padding-left: 8px; border-left: 2px solid; } .lf-fi.bullish { border-color: rgba(62,214,122,.6); } .lf-fi.bearish { border-color: rgba(232,160,168,.6); }
.lf-fi .lf-dir { width: 12px; height: 12px; margin-top: 2px; }
.lf-wc.sel, .lf-tc.sel { border-color: rgba(62,214,122,.55); box-shadow: 0 0 0 1px rgba(62,214,122,.25); background: #0C1810; }
.lf-join { position: absolute; left: 0; top: 0; z-index: 9; pointer-events: none; opacity: 0; transition: opacity .3s; overflow: visible; }
.lf-join.open { opacity: 1; }
.lf-join .fill { fill: #0C1810; filter: drop-shadow(0 24px 40px rgba(0,0,0,.5)); }
.lf-join .edge { fill: none; stroke: rgba(62,214,122,.6); stroke-width: 1; filter: drop-shadow(0 0 6px rgba(62,214,122,.35)); }
.lf-ex.joined, .lf-ex.joined.from-left, .lf-ex.joined.from-right { background: transparent; border-color: transparent; box-shadow: none; }
.lf-wc.sel.joined, .lf-tc.sel.joined { border-color: transparent; box-shadow: none; }
.lf-wc.sel.joined.join-left, .lf-tc.sel.joined.join-left { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.lf-wc.sel.joined.join-right, .lf-tc.sel.joined.join-right { border-top-left-radius: 0; border-bottom-left-radius: 0; }
.lf-ex.from-left, .lf-ex.from-right { border-color: rgba(62,214,122,.55); }
.lf-ghost { pointer-events: none; box-shadow: 0 18px 40px rgba(0,0,0,.45), 0 0 0 1px rgba(62,214,122,.5); }
.lf-ex { transform-origin: left center; }
.lf-ex.from-right { transform-origin: right center; }
.lf-ex:not(.open).from-left { transform: translateX(-14px) scale(.98); } .lf-ex:not(.open).from-right { transform: translateX(14px) scale(.98); }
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
.portrait .lf-wc.hasdrop :deep(.lc-num) { margin-bottom: 3px; }
.lf-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; max-width: 100%; }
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
.lf-pdir { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,.06); }
.lf-pdir.bull { color: #3ED67A; } .lf-pdir.bear { color: #F0A3AE; }
.lf-plist { overflow: hidden; display: flex; flex-direction: column; gap: 8px; }
.lf-plist p { font-size: 13px; line-height: 1.35; margin-top: 2px; }
.muted { color: #8FA396; }
.pg-leave-active { transition: opacity .45s ease-in, transform .45s cubic-bezier(.55,0,1,.45); }
.pg-enter-active { transition: opacity .5s ease-out, transform .6s cubic-bezier(.2,.8,.25,1); }
.pg-leave-to { opacity: 0; transform: translateY(70px); } /* the page drops down out of view */
.pg-enter-from { opacity: 0; transform: translateY(-70px); } /* the next one slides in from the top */
/* v10 (Dec 12): a page turn is a quick fade to the new page: the old page goes at once (no slide, no empty gap, no old cards lingering) */
.lf .lf-cards.pgx-leave-active { display: none !important; } /* beats the v9/v10 grid rule: the old page must take no space */ .pgx-enter-active { transition: opacity .3s ease-out; } .pgx-enter-from { opacity: 0; }
.pl-enter-active, .pl-leave-active, .pr-enter-active, .pr-leave-active { transition: opacity .35s, transform .45s cubic-bezier(.2,.8,.2,1); }
.pl-enter-from, .pl-leave-to { opacity: 0; transform: translateX(-30px); } .pr-enter-from, .pr-leave-to { opacity: 0; transform: translateX(30px); }
.lfn-enter-active, .lfn-leave-active { transition: opacity .7s; } .lfn-enter-from, .lfn-leave-to { opacity: 0; }
@keyframes lfhit { 0% { transform: scale(1); } 25% { transform: scale(1.025); } 100% { transform: scale(1); } }
@keyframes lfpulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .lf-live i, .lf-wc.hit { animation: none !important; } .pg-enter-active, .pg-leave-active { transition: opacity .4s; } }

/* ---------- game HUD polish (v5): glowing panel edges, chips, quest bar, vignette; restrained, green only ---------- */
.lf::after { content: ''; position: absolute; inset: 0; z-index: 1; pointer-events: none; background: radial-gradient(ellipse 85% 75% at 50% 55%, transparent 55%, rgba(0,6,2,.55) 100%); }
.lf-top { background: linear-gradient(180deg, rgba(10,26,16,.92), rgba(7,17,10,.75)); border-bottom: 1px solid rgba(62,214,122,.2); box-shadow: 0 1px 18px rgba(31,166,78,.12); }
.lf-tally { display: inline-flex; align-items: center; gap: 7px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; cursor: pointer; color: #8FA396; animation: lftallypop .6s ease-out; }
.lf-tally .lf-tl:empty { display: none; }
.lf-tally .pip { display: inline-flex; align-items: center; gap: 3px; letter-spacing: 0; text-transform: none; }
.lf-tally .pip svg { width: 13px; height: 13px; padding: 1.5px; border-radius: 50%; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; border: 1px solid currentColor; }
.lf-tally .pip b { font-size: 12px; font-weight: 600; }
.lf-tally .pip.in { color: #3ED67A; } .lf-tally .pip.in svg { box-shadow: 0 0 6px rgba(62,214,122,.45); }
.lf-tally .pip.out { color: #CFF5DC; }
.lf-tally .pip.veto, .lf-tally .pip.skip { color: #8FA396; } .lf-tally .pip.skip svg, .lf-tally .pip.veto svg { opacity: .8; }
.lf-tally:hover { border-color: rgba(62,214,122,.6); }
@keyframes lftallypop { 0% { transform: scale(.85); box-shadow: 0 0 0 rgba(62,214,122,0); } 45% { transform: scale(1.06); box-shadow: 0 0 18px rgba(62,214,122,.45); } 100% { transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .lf-tally { animation: none; } }
@media (max-width: 420px) { .lf-tally { display: none; } }
.lf-openq { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; white-space: nowrap; cursor: pointer; color: #8FA396; animation: lftallypop .6s ease-out; }
.lf-openq:hover { border-color: rgba(62,214,122,.6); }
.lf-openq b { font-size: 12px; font-weight: 600; color: #CFF5DC; }
.lf-qstack { position: relative; display: inline-block; width: 22px; height: 14px; }
.lf-qstack i { position: absolute; left: calc(var(--qi) * 3px); top: calc(var(--qi) * -1px + 4px); width: 10px; height: 8px; border-radius: 2px; box-shadow: 0 0 0 1px rgba(10,15,12,.85), 0 0 5px rgba(62,214,122,.25); animation: lfqdeal .5s ease-out both; animation-delay: calc(var(--qi) * 80ms); }
@keyframes lfqdeal { from { transform: translateY(-6px); opacity: 0; } to { transform: none; opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .lf-openq, .lf-qstack i { animation: none; } }
.lf-race { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; white-space: nowrap; cursor: pointer; color: #8FA396; animation: lftallypop .6s ease-out; }
.lf-race:hover { border-color: rgba(62,214,122,.6); }
.lf-race.leads { color: #CFF5DC; }
.lf-rtrack { width: 64px; height: 16px; overflow: visible; }
.lf-rtrack .ln { stroke: rgba(143,163,150,.35); stroke-width: 1.2; stroke-dasharray: 2 2.5; }
.lf-rtrack .fin { stroke: rgba(62,214,122,.55); stroke-width: 1.4; }
.lf-rtrack .rn { transition: transform 1.2s cubic-bezier(.2,.8,.2,1); }
.lf-rtrack .rn circle { fill: #8FA396; opacity: .75; }
.lf-rtrack .rn text { font-size: 5.5px; font-weight: 700; fill: #8FA396; }
.lf-rtrack .rn.me circle { fill: #3ED67A; opacity: 1; filter: drop-shadow(0 0 2.5px rgba(62,214,122,.8)); }
.lf-race:not(.leads) .lf-rtrack .rn.me circle { fill: #CFF5DC; filter: none; }
.lf-race.leads .lf-rtrack .rn.me circle { filter: drop-shadow(0 0 4px rgba(62,214,122,.9)); animation: lfracepulse 2.4s ease-in-out infinite; }
@keyframes lfracepulse { 0%, 100% { opacity: .7; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .lf-race, .lf-race.leads .lf-rtrack .rn.me circle { animation: none; } .lf-rtrack .rn { transition: none; } }
@media (max-width: 560px) { .lf-race { display: none; } }
.lf-form { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; white-space: nowrap; cursor: pointer; color: #8FA396; animation: lftallypop .6s ease-out; }
.lf-form b { font-size: 12px; font-weight: 600; color: #CFF5DC; }
.lf-form:hover { border-color: rgba(62,214,122,.6); }
.lf-fpips { display: inline-flex; align-items: center; gap: 3px; }
.lf-fpips i { display: block; width: 7px; height: 7px; border-radius: 50%; border: 1px solid currentColor; }
.lf-fpips i.w { color: #3ED67A; background: #3ED67A; box-shadow: 0 0 5px rgba(62,214,122,.5); }
.lf-fpips i.l { color: #FDA4AF; background: rgba(253,164,175,.25); }
.lf-fpips i.e { color: #8FA396; background: transparent; }
.lf-fpips i.last { width: 9px; height: 9px; }
.lf-fpips i.last.w { box-shadow: 0 0 6px rgba(62,214,122,.85); animation: lfformlast 2.4s ease-in-out infinite; }
.lf-form.hot { color: #FCD34D; border-color: rgba(252,211,77,.55); box-shadow: 0 0 12px rgba(252,211,77,.28); }
.lf-form.hot b { color: #FDE68A; }
@keyframes lfformlast { 0%, 100% { opacity: .75; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .lf-form, .lf-fpips i.last.w { animation: none; } }
@media (max-width: 620px) { .lf-form { display: none; } }
.lf-p3 { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; white-space: nowrap; color: #8FA396; cursor: default; animation: lftallypop .6s ease-out; }
.lf-p3:hover { border-color: rgba(62,214,122,.6); }
.lf-p3bar { width: 54px; height: 10px; overflow: visible; }
.lf-p3bar .tr { fill: rgba(143,163,150,.18); stroke: rgba(143,163,150,.35); stroke-width: .5; }
.lf-p3bar .fl { fill: #1FA64E; opacity: .7; }
.lf-p3bar .sg.live .fl { fill: #3ED67A; opacity: 1; filter: drop-shadow(0 0 3px rgba(62,214,122,.9)); animation: lfp3glow 2.4s ease-in-out infinite; }
@keyframes lfp3glow { 0%, 100% { opacity: .7; } 50% { opacity: 1; } }
.lf-p3t { color: #CFF5DC; }
.lf-p3p { display: inline-flex; align-items: center; gap: 2px; font-size: 10px; letter-spacing: .04em; }
.lf-p3p i { display: inline-grid; place-items: center; width: 13px; height: 13px; border-radius: 50%; border: 1px solid currentColor; font-style: normal; font-size: 9px; line-height: 1; }
.lf-p3p.in { color: #3ED67A; } .lf-p3p.in i { box-shadow: 0 0 6px rgba(62,214,122,.45); }
.lf-p3p.watch { color: #FCD34D; } .lf-p3p.watch i { box-shadow: 0 0 5px rgba(252,211,77,.5); animation: lfp3watch 1.8s ease-in-out infinite; }
@keyframes lfp3watch { 0%, 100% { opacity: .65; } 50% { opacity: 1; } }
.lf-p3p.obs, .lf-p3p.none, .lf-p3p.wait { color: #8FA396; } .lf-p3p.wait i { border-style: dashed; opacity: .8; }
@media (prefers-reduced-motion: reduce) { .lf-p3, .lf-p3bar .sg.live .fl, .lf-p3p.watch i { animation: none; } }
@media (max-width: 700px) { .lf-p3 { display: none; } }
.lf-hudchip { padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(62,214,122,.35); background: rgba(10,30,18,.7); box-shadow: 0 0 10px rgba(31,166,78,.18); color: #CFF5DC; }
.lf-lane h2 { display: inline-flex; align-items: center; gap: 6px; color: #CFE3D5; text-shadow: 0 0 10px rgba(62,214,122,.25); }
.lf-lane h2::after { content: ''; flex: 1; min-width: 40px; height: 1px; margin-left: 6px; background: linear-gradient(90deg, rgba(62,214,122,.45), transparent); }
.lf-wc, .lf-tc { background: linear-gradient(180deg, rgba(18,42,27,.8), rgba(9,23,14,.8)); border-color: rgba(62,214,122,.16); box-shadow: inset 0 1px 0 rgba(190,255,215,.06), 0 0 12px rgba(31,166,78,.06); }
.lf-wc.pinned { border-color: rgba(62,214,122,.4); box-shadow: inset 0 1px 0 rgba(190,255,215,.08), 0 0 16px rgba(31,166,78,.16); }
.lf-kpi::before, .lf-sec::before, .lf-quest::before { content: ''; position: absolute; top: 0; left: -40%; width: 40%; height: 1px; background: linear-gradient(90deg, transparent, rgba(170,255,205,.7), transparent); animation: lfsweep 9s linear infinite; }
/* Dec 11: the sweep moves by transform (compositor only); animating `left` re-laid-out and repainted the lanes every frame */
@keyframes lfsweep { 0% { transform: translateX(0); } 60%, 100% { transform: translateX(375%); } }
.lf-fi.hang { padding: 6px 10px; border-radius: 10px; background: rgba(8,24,14,.8); box-shadow: 0 0 0 1px rgba(62,214,122,.28), 0 0 18px rgba(31,166,78,.15); }
.lf-quest { position: relative; display: flex; align-items: center; gap: 12px; padding: 6px 16px 6px 8px; border-radius: 999px; border: 1px solid rgba(62,214,122,.28); background: rgba(8,22,13,.78); box-shadow: 0 0 18px rgba(31,166,78,.12); overflow: hidden; max-width: min(720px, 92vw); }
.lf-quest .q { position: relative; flex: none; width: 120px; height: 8px; border-radius: 999px; background: #14261A; overflow: hidden; }
.lf-quest .q i { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: linear-gradient(90deg, #168A3C, #6EE7A0); box-shadow: 0 0 10px rgba(62,214,122,.6); transition: width 1.2s; }
.lf-quest .lf-say { padding: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #CFE3D5; }
.portrait .lf-quest .q { width: 64px; }
.portrait .lf-lane h2 { letter-spacing: .08em; }
.portrait .lf-tc .lf-sx { display: none; }
.portrait .lf-tc > .flex { gap: 6px; min-width: 0; }
.portrait .lf-lane h2::after { min-width: 0; }
.portrait .lf-quest .lf-say { font-size: 13px; }
@media (prefers-reduced-motion: reduce) { .lf-quest::before, .lf-lane::before { animation: none; display: none; } }

/* ---------- trading floor (v6): framed side panels over the room, wall highlight, index chips ---------- */
.lf-idx { font-size: 12px; color: #8FA396; white-space: nowrap; } .lf-idx b { font-weight: 600; margin-left: 3px; }
.lf:not(.portrait) .lf-lane { padding: 12px 12px 10px; box-sizing: border-box; border-radius: 16px; border: 1px solid rgba(62,214,122,.24); background: linear-gradient(180deg, rgba(9,26,16,.77), rgba(5,15,9,.75)); box-shadow: inset 0 1px 0 rgba(190,255,215,.07), 0 0 26px rgba(31,166,78,.12), 0 18px 40px rgba(0,0,0,.45); }
.lf:not(.portrait) .lf-lane::before { content: ''; position: absolute; top: 0; left: -40%; width: 40%; height: 1px; background: linear-gradient(90deg, transparent, rgba(170,255,205,.7), transparent); animation: lfsweep 11s linear infinite; }
.lf-wc.onwall, .lf-tc.onwall { border-color: rgba(110,231,160,.7); box-shadow: inset 0 1px 0 rgba(190,255,215,.1), 0 0 0 1px rgba(62,214,122,.35), 0 0 18px rgba(31,166,78,.3); }
@media (max-width: 1100px) { .lf-idx { display: none; } }
.narrowlane .lf-wc .lf-sx, .narrowlane .lf-tc .lf-sx { display: none; }
/* v9 main-screen detail fade (t2916u) */
.wdf-enter-active, .wdf-leave-active { transition: opacity .6s ease; }
.wdf-enter-from, .wdf-leave-to { opacity: 0; }
</style>
