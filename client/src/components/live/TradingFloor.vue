<template>
  <div ref="box" class="tf" :class="{ flat: mode !== '3d', swipe: mode !== '3d' && swipe, v9: V9 && mode === '3d', r11: R11 && mode === '3d' }">
    <div v-show="mode === '3d'" ref="gl" class="tf-gl" />
    <!-- v11c: the curved wall's panel frames (backgrounds and borders drawn ON the glass: curved outlines in screen space) -->
    <svg v-if="cv" class="tf-frames" aria-hidden="true" data-testid="curve-frames">
      <defs>
        <linearGradient id="cvfFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0b2416" stop-opacity=".78" /><stop offset="1" stop-color="#04110a" stop-opacity=".9" /></linearGradient>
        <linearGradient id="cvfRib" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0d2a1a" stop-opacity=".82" /><stop offset="1" stop-color="#051309" stop-opacity=".92" /></linearGradient>
      </defs>
      <path v-for="(f, k) in allFrames" :key="k" :d="f.d" class="cvf" :class="f.kind" />
    </svg>

    <!-- the market wall: Portfolio left, rotating chart centre, Sectors right (live HTML over the wall screen) -->
    <section ref="wallEl" class="tf-wall" :class="{ 'cv-on': !!cv }" :style="wallStyle" data-testid="market-wall" :data-item="wall.chart?.key ?? (wall.news ? 'news' : 'none')">
      <div class="tw-pf" data-cf="pf" data-testid="kpis" @click.stop="emit('portfolio')" @mouseenter="hoverPf = true" @mouseleave="hoverPf = false">
        <div class="tw-lbl flex" data-cv><span>Portfolio</span><span v-if="pfCur" class="tw-pk ml-auto"><i v-for="x in wall.pf!.periods" :key="x.k" :class="{ on: x.k === pfCur.k }">{{ x.k === 'All' ? 'All' : x.k }}</i></span></div>
        <div class="tw-big tabular-nums" data-cv>{{ usd0(wall.pf?.equity) }}</div>
        <template v-if="pfCur">
          <div :key="'p' + pfCur.k" class="tw-per" data-cv>
            <div class="tw-pchg tabular-nums" :class="tone(pfCur.change)">{{ signedUsd(pfCur.change) }}<small v-if="pfCur.pct != null"> {{ pct(pfCur.pct) }}</small></div>
            <div class="tw-plbl">{{ pfCur.label }}{{ pfCur.since ? ` ${pfCur.since}` : '' }}</div>
            <svg v-if="pfCdl" viewBox="0 0 100 30" preserveAspectRatio="none" class="tw-pspark tw-pcdl" aria-hidden="true" data-testid="pf-candles">
              <line x1="0" x2="100" :y1="pfCdl.base" :y2="pfCdl.base" class="bl" />
              <g v-for="(k, i) in pfCdl.k" :key="i" :class="[k.up ? 'u' : 'd', { dim: k.dim }]"><line :x1="k.x" :x2="k.x" :y1="k.hi" :y2="k.lo" /><rect :x="k.x - k.w / 2" :y="k.top" :width="k.w" :height="k.h" /></g>
            </svg>
            <svg v-else-if="pfSpark" viewBox="0 0 100 30" preserveAspectRatio="none" class="tw-pspark" :class="tone(pfCur.change)" aria-hidden="true"><path :d="pfSpark.area" class="ar" /><polyline :points="pfSpark.line" /><line x1="0" x2="100" :y1="pfSpark.base" :y2="pfSpark.base" class="bl" /></svg>
            <div v-else class="tw-pspark" />
          </div>
          <div class="tw-rows" data-cv>
            <div><span>Open P&amp;L</span><b class="tabular-nums" :class="tone(wall.pf?.openPnl)">{{ signedUsd(wall.pf?.openPnl) }}</b></div>
            <div><span>Realized</span><b class="tabular-nums" :class="tone(wall.pf?.realized)">{{ signedUsd(wall.pf?.realized) }}</b></div>
            <div><span>Invested</span><b class="tabular-nums">{{ usd0(wall.pf?.invested) }}</b></div>
            <div><span>Cash</span><b class="tabular-nums">{{ usd0(wall.pf?.cash) }}</b></div>
          </div>
        </template>
        <div v-else class="tw-rows" data-cv>
          <div><span>Today</span><b class="tabular-nums" :class="tone(wall.pf?.today)">{{ signedUsd(wall.pf?.today) }}<small v-if="wall.pf?.todayPct != null"> ({{ pct(wall.pf.todayPct) }})</small></b></div>
          <div><span>Open P&amp;L</span><b class="tabular-nums" :class="tone(wall.pf?.openPnl)">{{ signedUsd(wall.pf?.openPnl) }}</b></div>
          <div><span>Realized</span><b class="tabular-nums" :class="tone(wall.pf?.realized)">{{ signedUsd(wall.pf?.realized) }}</b></div>
          <div><span>Since start</span><b class="tabular-nums" :class="tone(wall.pf?.returnPct)">{{ wall.pf?.returnPct == null ? '—' : pct(wall.pf.returnPct) }}</b></div>
          <div><span>Invested</span><b class="tabular-nums">{{ usd0(wall.pf?.invested) }}</b></div>
          <div><span>Cash</span><b class="tabular-nums">{{ usd0(wall.pf?.cash) }}</b></div>
        </div>
      </div>
      <div class="tw-mid" data-cf="mid" @click.stop="wall.chart?.symbol && emit('stock', wall.chart.symbol)">
          <div v-if="wall.news" key="news" class="tw-news" data-cv>
            <div class="tw-lbl">{{ wall.news.symbol === 'MARKET' ? 'Market news' : wall.news.symbol }} · {{ wall.news.source }} · {{ wall.news.when }}</div>
            <p><svg viewBox="0 0 12 12" class="tw-dir" :class="wall.news.label"><path :d="wall.news.label === 'bullish' ? 'M6 1.5l4.5 6.5h-9z' : 'M6 10.5L1.5 4h9z'" /></svg>{{ wall.news.headline }}</p>
            <div class="tw-lbl">{{ wall.news.label }} · score {{ wall.news.score > 0 ? '+' : '' }}{{ wall.news.score.toFixed(2) }}</div>
          </div>
          <div v-else-if="wall.baro" key="baro" class="tw-baro" data-testid="barometer">
            <div class="tw-ch" data-cv><b>Market barometer</b><span class="tw-sub">{{ baroSub }}</span><span class="tw-tf">1D</span></div>
            <div class="tb-body">
              <div v-if="wall.baro.vix" class="tb-g" data-cv>
                <svg viewBox="0 0 120 72" class="tb-dial" aria-hidden="true">
                  <path :d="arcFull" class="tb-track" />
                  <path v-for="(b, i) in vixBands" :key="i" :d="b.d" class="tb-band" :class="b.tone" />
                  <g class="tb-needle" :style="{ transform: `rotate(${vixDeg}deg)` }"><line x1="60" y1="60" x2="60" y2="20" /><circle cx="60" cy="60" r="4" /></g>
                </svg>
                <div class="tb-v tabular-nums">{{ wall.baro.vix.v.toFixed(1) }}<small v-if="wall.baro.vix.chg != null"> {{ pct(wall.baro.vix.chg, 0) }}</small></div>
                <div class="tw-lbl">VIX</div><div class="tb-z">{{ wall.baro.vix.zone }}</div>
                <svg v-if="vixSpark" viewBox="0 0 100 18" preserveAspectRatio="none" class="tb-spark" aria-hidden="true"><polyline :points="vixSpark.pts" pathLength="1" /><circle cx="100" :cy="vixSpark.y" r="2.2" /></svg>
              </div>
              <div v-if="wall.baro.fng" class="tb-g" data-cv :class="{ extreme: wall.baro.fng.v <= 25 || wall.baro.fng.v >= 75 }">
                <svg viewBox="0 0 120 72" class="tb-dial" aria-hidden="true">
                  <path :d="arcFull" class="tb-track" />
                  <path v-for="(b, i) in fngBands" :key="i" :d="b.d" class="tb-band" :class="b.tone" />
                  <g class="tb-needle" :style="{ transform: `rotate(${fngDeg}deg)` }"><line x1="60" y1="60" x2="60" y2="20" /><circle cx="60" cy="60" r="4" /></g>
                </svg>
                <div class="tb-v tabular-nums">{{ Math.round(wall.baro.fng.v) }}</div>
                <div class="tw-lbl" title="Crypto Fear &amp; Greed index">F/G</div><div class="tb-z" :class="{ hot: wall.baro.fng.v <= 25 }">{{ wall.baro.fng.label }}</div>
                <svg v-if="fngSpark" viewBox="0 0 100 18" preserveAspectRatio="none" class="tb-spark hot" aria-hidden="true"><polyline :points="fngSpark.pts" pathLength="1" /><circle cx="100" :cy="fngSpark.y" r="2.2" /></svg>
                <div v-if="wall.baro.fearStreak >= 2" class="tb-streak tabular-nums" data-testid="fear-streak">{{ wall.baro.fearStreak }} d in extreme fear</div>
              </div>
              <div class="tb-rows" data-cv>
                <div v-if="wall.baro.spx"><span>S&amp;P 500</span><b class="tabular-nums" :class="tone(wall.baro.spx.chg)">{{ wall.baro.spx.chg == null ? Math.round(wall.baro.spx.v).toLocaleString() : pct(wall.baro.spx.chg) }}</b></div>
                <div v-if="wall.baro.ndx"><span>Nasdaq-100</span><b class="tabular-nums" :class="tone(wall.baro.ndx.chg)">{{ wall.baro.ndx.chg == null ? Math.round(wall.baro.ndx.v).toLocaleString() : pct(wall.baro.ndx.chg) }}</b></div>
                <div v-if="wall.baro.tnx"><span>10y</span><b class="tabular-nums">{{ wall.baro.tnx.v.toFixed(2) }}%<small v-if="wall.baro.tnx.prev != null"> {{ bp(wall.baro.tnx.v - wall.baro.tnx.prev) }}</small></b></div>
                <div v-if="wall.baro.btc"><span>Bitcoin</span><b class="tabular-nums" :class="tone(wall.baro.btc.chg)">{{ usd0(wall.baro.btc.v) }}<small v-if="wall.baro.btc.chg != null"> {{ pct(wall.baro.btc.chg, 1) }}</small></b></div>
                <div v-if="wall.baro.btc?.fromHigh != null"><span>vs record</span><b class="tabular-nums down">{{ pct(wall.baro.btc!.fromHigh!, 0) }}</b></div>
                <div v-if="wall.baro.halving"><span>BTC halving</span><b class="tabular-nums">{{ wall.baro.halving.daysToNext }} d<small> est.</small></b></div>
              </div>
            </div>
            <div class="tw-foot" data-cv><span class="tw-note">{{ baroNote }}</span><span class="tb-line tabular-nums"><template v-for="x in baroLine" :key="x.k"><span>{{ x.k }} <b :class="tone(x.chg)">{{ pct(x.chg!, 1) }}</b></span></template></span></div>
          </div>
          <div v-else-if="wall.chart" :key="chartBase" class="tw-chart">
            <div class="tw-ch" data-cv>
              <b>{{ wall.chart.title }}</b><span class="tw-sub">{{ wall.chart.sub }}</span><span v-if="wall.chart.tfs" class="tw-tfs"><i v-for="t in wall.chart.tfs" :key="t" :class="{ on: '1' + t === wall.chart.tf }">{{ t }}</i></span><span v-else class="tw-tf">{{ wall.chart.tf }}</span>
              <span class="ml-auto tabular-nums tw-px">{{ wall.chart.price != null ? wall.chart.price.toFixed(2) : '' }}</span>
              <span v-if="wall.chart.change != null" class="tabular-nums tw-chg" :class="wall.chart.change >= 0 ? 'up' : 'down'">{{ pct(wall.chart.change) }} {{ wall.chart.change >= 0 ? '▲' : '▼' }}</span>
            </div>
            <div class="tw-cv"><canvas ref="cc" class="tw-canvas" /><canvas ref="cg" class="tw-canvas tw-ghost" aria-hidden="true" /><template v-if="cv"><canvas v-for="i in SLICES" :key="i" :ref="(el) => (slices[i - 1] = el as HTMLCanvasElement)" class="tw-slice" data-cv :style="{ left: ((i - 1) * 100) / SLICES + '%', width: 100 / SLICES + '%' }" aria-hidden="true" /></template></div>
            <div v-if="wall.status" class="tw-foot" data-cv><span class="tw-status inl">{{ wall.status }}</span></div><!-- LQ-17: the bar details line is in the chart's help, so the chart gets the room -->
          </div>
          <div v-else key="none" class="tw-empty"><span class="tw-loading" data-cv>Charts loading…</span></div>
        <div v-if="wall.status && (wall.news || !wall.chart)" class="tw-status" data-cv>{{ wall.status }}</div>
      </div>
      <div class="tw-sec" data-cf="sec" data-testid="sectors" :data-page="rPage" @mouseenter="hoverR = true" @mouseleave="hoverR = false">
        <div class="tw-lbl flex" data-cv><span>{{ rPage === 'market' ? 'Market' : rPage === 'crypto' ? 'Crypto · watch only' : 'Sectors · today' }}</span><span class="ml-auto">{{ rPage === 'sectors' ? '1 wk' : rPage === 'market' ? dShort(wall.market?.stocksAsOf ?? null) : '' }}</span></div>
        <div v-if="rPage === 'market' && wall.market" key="mkt" class="tw-pg tw-mkt">
          <div v-for="m in mktRows" :key="m.k" class="tw-mrow" data-cv><span class="tw-sn">{{ m.k }}</span><b class="tabular-nums">{{ m.v }}</b><span class="tabular-nums" :class="m.tone">{{ m.chg }}</span></div>
        </div>
        <div v-else-if="rPage === 'crypto' && wall.market" key="cry" class="tw-pg tw-cry">
          <div v-if="wall.market.fng" class="tb-g" data-cv :class="{ extreme: wall.market.fng.v <= 25 || wall.market.fng.v >= 75 }">
            <svg viewBox="0 0 120 66" class="tb-dial" aria-hidden="true">
              <path :d="arcFull" class="tb-track" />
              <path v-for="(b, i) in fngBands" :key="i" :d="b.d" class="tb-band" :class="b.tone" />
              <g class="tb-needle" :style="{ transform: `rotate(${mFngDeg}deg)` }"><line x1="60" y1="60" x2="60" y2="20" /><circle cx="60" cy="60" r="4" /></g>
            </svg>
            <div class="tb-v tabular-nums">{{ Math.round(wall.market.fng.v) }}</div>
            <div class="tb-z" :class="{ hot: wall.market.fng.v <= 25 }">Fear &amp; Greed · {{ wall.market.fng.label }}</div>
          </div>
          <div class="tw-mkt">
            <div v-for="m in cryRows" :key="m.k" class="tw-mrow" data-cv><span class="tw-sn">{{ m.k }}</span><b class="tabular-nums">{{ m.v }}</b><span class="tabular-nums" :class="m.tone">{{ m.chg }}</span></div>
          </div>
        </div>
        <div v-else key="sec" class="tw-pg">
          <div v-for="s in (wall.sectors || []).slice(0, rowsFit)" :key="s.sector" class="tw-srow" data-cv>
            <span class="tw-sn">{{ s.short }}</span>
            <span class="tabular-nums" :class="tone(s.day)">{{ pct(s.day, 1) }}</span>
            <span class="tw-bar"><i :class="s.week >= 0 ? 'up' : 'down'" :style="{ width: Math.min(100, (Math.abs(s.week) / secMax) * 100) + '%' }" /></span>
          </div>
          <div v-if="!wall.sectors?.length" class="tw-lbl" data-cv>Sectors unavailable</div>
        </div>
        <div v-if="rPages.length > 1" class="tw-dots" data-cv aria-hidden="true"><i v-for="p in rPages" :key="p" :class="{ on: p === rPage }" /></div>
      </div>
    <slot name="wall" />
    </section>

    <!-- v11: the NEWS & MARKET INFO ribbon across the top of the curved wall (in place of the ceiling ring; same items) -->
    <RibbonNews v-if="ribbonStyle" ref="ribEl" class="tf-ribbon" :class="{ 'cv-on': !!cv }" :style="ribbonStyle" :items="ticker" :stories="ribbonStories" :gap="feed?.gap ?? null" :ai="feed?.aiBtn ?? null" :indices="ribbonIdx" :closed="!scan.marketOpen" :reduced="reduced" :curve="cv && ribU ? { cv, u: ribU } : null" @ai="(t: string | null) => emit('ai', t)" />

    <!-- desk ticker pills (3D): one rounded pill above each monitor, as wide as the monitor, showing the stock it is
         on now (the strategy's name and count are on the LED readout under the monitor); or a compact strategy grid
         (small screens, no WebGL) -->
    <template v-if="mode === '3d'">
      <button v-for="d in desks" :key="d.strategyId" class="tf-tag" :class="[d.status, { hit: hitSet.has(d.strategyId), deal: dealSet.has(d.strategyId) }]" :style="tagStyle(d.strategyId)"
        :title="`${d.name}: ${d.opportunityCount} potential ${d.opportunityCount === 1 ? 'buy' : 'buys'}`" :aria-label="`${d.name}: ${d.opportunityCount} potential ${d.opportunityCount === 1 ? 'buy' : 'buys'}${d.open ? `, ${d.open} in trades` : ''}${tagC(d) ? `, now showing ${tagC(d)!.symbol}` : ''}`" @click.stop="openDesk(d.strategyId)">
        <span v-if="lead?.id === d.strategyId" :key="lead.key" class="tf-crown" :title="lead.title" data-testid="desk-crown"><svg class="cr" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L1 4 L7 8.5 L12 1.5 L17 8.5 L23 4 L22 14 Z" /><circle cx="1" cy="4" r="1.4" /><circle cx="12" cy="1.5" r="1.4" /><circle cx="23" cy="4" r="1.4" /></svg></span>
        <span v-if="V9" class="tf-stock v9" data-testid="desk-code"><i class="lg" :class="{ zero: !d.opportunityCount }" :title="`${d.opportunityCount} potential ${d.opportunityCount === 1 ? 'buy' : 'buys'}`">{{ d.opportunityCount }}</i><b :title="`${d.name} (${d.strategyId})`">{{ strategyCode(d.strategyId) }}</b><i class="lg rt" :class="{ zero: !d.open }" :title="`${d.open} in ${d.open === 1 ? 'trade' : 'trades'}`">{{ d.open }}</i></span>
        <span v-else-if="tagC(d)" class="tf-stock"><i class="lg" :class="{ zero: !d.opportunityCount }" :title="`${d.opportunityCount} potential ${d.opportunityCount === 1 ? 'buy' : 'buys'}`">{{ d.opportunityCount }}</i><b>{{ tagC(d)!.symbol }}</b><em v-if="meta(tagC(d)!.symbol).sector">{{ meta(tagC(d)!.symbol).sector }}</em><i class="lg rt" :class="{ zero: !d.open }" :title="`${d.open} in ${d.open === 1 ? 'trade' : 'trades'}`">{{ d.open }}</i></span>
        <span v-else class="tf-stock none"><i class="lg zero" title="0 potential buys">0</i><b>No stocks</b><i class="lg rt" :class="{ zero: !d.open }" :title="`${d.open} in ${d.open === 1 ? 'trade' : 'trades'}`">{{ d.open }}</i></span>
      </button>
    </template>
    <!-- v9 (t2916u): the desk monitors themselves are clickable: a transparent hit area laid on each monitor's projected quad -->
    <template v-if="V9 && mode === '3d'">
      <button v-for="h in monitorHits" :key="'hit' + h.id" class="tf-mhit" :style="h.style" :aria-label="h.label" :title="h.label" data-testid="desk-monitor-hit" @click.stop="pickDesk(h.id)" />
    </template>
    <div v-else class="tf-grid" data-testid="desk-grid" :style="swipe ? {} : { top: flatWallH + 8 + 'px' }">
      <button v-for="d in gridDesks" :key="d.strategyId" class="tf-cell" :class="[d.status, { hit: hitSet.has(d.strategyId) }]" @click.stop="openDesk(d.strategyId)">
        <div class="flex items-center gap-2"><span v-if="lead?.id === d.strategyId" class="tf-crown flat" :title="lead.title" data-testid="desk-crown"><svg class="cr" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L1 4 L7 8.5 L12 1.5 L17 8.5 L23 4 L22 14 Z" /><circle cx="1" cy="4" r="1.4" /><circle cx="12" cy="1.5" r="1.4" /><circle cx="23" cy="4" r="1.4" /></svg></span><b>{{ d.name }}</b><span class="ct tabular-nums ml-auto">{{ d.opportunityCount }}</span></div>
        <template v-if="cur(d)">
          <div class="flex items-baseline gap-2"><span class="sym">{{ cur(d)!.symbol }}</span><span class="muted text-xs">{{ cur(d)!.met }}/{{ cur(d)!.of }}</span></div>
          <svg viewBox="0 0 100 24" preserveAspectRatio="none" class="sp"><path :d="spark(cur(d)!.spark)" /></svg>
        </template>
        <div v-else class="muted text-xs">{{ d.status === 'disabled' ? 'inactive' : d.status === 'error' ? 'last known list' : 'no candidates' }}</div>
      </button>
    </div>

    <!-- desk detail: what this strategy is watching -->
    <div v-if="deskOpen" class="tf-dd" @click.stop>
      <div class="flex items-center gap-2"><b class="text-lg">{{ deskOpen.name }}</b><span class="muted text-sm">{{ deskOpen.long }}</span><button class="ml-auto lf-x" title="Close" @click="deskId = null">✕</button></div>
      <div class="muted text-xs mb-2">{{ deskOpen.opportunityCount }} potential {{ deskOpen.opportunityCount === 1 ? 'buy' : 'buys' }} · {{ scanLine }}</div>
      <ul>
        <li v-for="c in deskOpen.candidates" :key="c.symbol" @click="emit('stock', c.symbol)">
          <b>{{ c.symbol }}</b><span class="muted text-xs">{{ c.status }} · {{ c.met }}/{{ c.of }}</span>
          <svg viewBox="0 0 100 24" preserveAspectRatio="none" class="sp"><path :d="spark(c.spark)" /></svg>
          <span class="tabular-nums">{{ c.price?.toFixed(2) ?? '—' }}</span>
        </li>
        <li v-if="!deskOpen.candidates.length" class="muted">Nothing on this strategy's list right now.</li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onBeforeUpdate, onMounted, onUpdated, ref, shallowRef, watch } from 'vue'
import { perfAdd, perfTime } from '../../lib/live/perf'
import { quadMatrix3d } from '../../lib/floor/homography'
import type { DeskState, ScanInfo } from '../../lib/floor/desks'
import { drawDesk, drawDeskV5, drawDeskV9, type DeskChart, type ShownStock } from '../../lib/floor/monitors'
import type { FloorScene9 } from '../../lib/floor/scene9'
import type { Floor9Proxy } from '../../lib/floor/floor9Proxy'
import { boardKey, type DeskBoard } from '../../lib/floor/board'
import { drawBoard9 } from '../../lib/floor/boardDraw'
/** Dec 11: the desk scoreboard takes a turn in each v9 monitor's rotation, before its stocks (a sentinel entry). */
const BOARD = '__board'
import { strategyCode } from '../../lib/floor/strategyCode'
import type { FloorScene, Projected } from '../../lib/floor/scene'
import { TICKER_INDICES, tickerItems, tickerFeed, tickerKey, type FeedHeadline, type FeedEvent } from '../../lib/floor/ticker'
import { newsRibbon, type NewsItem, type WideStory } from '../../lib/floor/newsRibbon'
import { skylineBuildings, skylineKey } from '../../lib/floor/skyline'
import { deskTone, healthGlow, type DeskTone } from '../../lib/floor/deskTone'
import { leaderOf } from '../../lib/live/leader'
import { room9, room10, room11, roomOptions } from '../../lib/floor/room'
import RibbonNews from './RibbonNews.vue'
import { curveFrames, curvePass, curveReset, kAt, onCurveFrame, setCurveFrames, unrollSize, type Unroll } from '../../lib/floor/curve'
import { arc, bands, frac, needleDeg, sparkPts, FNG_BANDS, VIX_BANDS, VIX_RANGE, type Baro, type BaroStat } from '../../lib/live/baro'
import { pfCandles, type PfPeriod } from '../../lib/floor/wallPanels'
import { drawCandles, type LevelKind } from '../../lib/floor/candleChart'
import { liquidityOn } from '../../lib/liquidityPref'
import { towerWindows, towerKey } from '../../lib/floor/towers'
import { deskShowAt, deskShowPhase, deskShowStocks, deskTier, deskUpCount, type DeskShow } from '../../lib/floor/deskShow'

export interface WallData {
  pf: { equity: number | null; today: number | null; todayPct: number | null; openPnl: number | null; realized: number | null; returnPct: number | null; invested: number | null; cash: number | null; periods?: PfPeriod[] } | null
  sectors: { sector: string; short: string; day: number; week: number }[]
  /** levels: dashed price lines (a trade's entry, stop and target); entryAt: the entry day (shades the bars since) */
  chart: { key: string; symbol: string | null; title: string; sub: string; tf: string; price: number | null; change: number | null; candles: { d?: string; o: number; h: number; l: number; c: number; v: number }[]; note: string; tfs?: string[]; levels?: { v: number; k: LevelKind }[]; entryAt?: string | null; bars?: number } | null
  /** the latest market journal day, for the right panel's Market and Crypto pages (display only) */
  market?: Baro | null
  news: { symbol: string; headline: string; label: string; score: number; source: string; when: string } | null
  baro?: Baro | null
  status: string | null
}
const props = defineProps<{ detail?: boolean; feed?: { news: FeedHeadline[]; market: FeedHeadline[]; events: FeedEvent[]; held: string[]; watched: string[]; now: number; wide?: WideStory[]; gap?: { text: string; title: string } | null; ai?: NewsItem[]; aiBtn?: { title: string; fresh: boolean } | null } | null; desks: DeskState[]; scan: ScanInfo; wall: WallData; reduced: boolean; flat: boolean; swipe?: boolean; inset?: number; charts: Record<string, DeskChart | undefined>; meta: (sym: string) => { sector: string | null; n: number }; bySymbol?: Record<string, { sector?: string | null; day: number | null }> | null; deskPnl?: Record<string, number> | null; deskHealth?: Record<string, number> | null; boards?: Record<string, DeskBoard> | null }>()
const emit = defineEmits<{ (e: 'desk', id: string): void; (e: 'portfolio'): void; (e: 'stock', sym: string): void; (e: 'need', syms: string[]): void; (e: 'fallback', on: boolean): void; (e: 'sides', v: Projected['sides'] | null): void; (e: 'pick', v: { symbol: string; side: 'buy' | 'trade' | 'desk' }): void; (e: 'ai', theme: string | null): void }>()

const box = ref<HTMLElement>(), gl = ref<HTMLElement>(), cc = ref<HTMLCanvasElement>(), cg = ref<HTMLCanvasElement>()
/** The chart's identity without its timeframe: Day → Week → Month of one stock keep the same panel and crossfade the canvas. */
const baseOf = (k: string) => k.replace(/:[DWM]$/, '')
const chartBase = computed(() => (props.wall.chart ? baseOf(props.wall.chart.key) : 'none'))
let drawnKey = ''
const XFADE_MS = 700
const scene = shallowRef<FloorScene | FloorScene9 | Floor9Proxy | null>(null)
const failed = ref(false)
const mode = computed(() => (props.flat || failed.value ? '2d' : '3d'))
watch(failed, (v) => emit('fallback', v), { immediate: true })
const proj = shallowRef<Projected | null>(null)
watch(proj, (p) => emit('sides', mode.value === '3d' && p?.sides ? p.sides : null))
const size = ref({ w: 1, h: 1 })
const hitSet = ref(new Set<string>())
const dealSet = ref(new Set<string>())
const deskId = ref<string | null>(null)
const deskOpen = computed(() => props.desks.find((d) => d.strategyId === deskId.value) ?? null)
/** v9 (t2916u): a desk's tag or monitor opens the stock that desk's monitor shows now on the main screen (the desk list pop-over stays for ?room=v5). */
const deskShown = (id: string): string | null => {
  const d = props.desks.find((x) => x.strategyId === id)
  if (!d) return null
  const sym = shows.value[id]?.stock?.symbol
  if (sym === BOARD) return null // the scoreboard is up: the desk itself opens
  return (sym && d.candidates.some((c) => c.symbol === sym) ? sym : null) ?? cur(d)?.symbol ?? null
}
function pickDesk(id: string) {
  const sym = deskShown(id)
  if (sym) emit('pick', { symbol: sym, side: 'desk' })
  else openDesk(id)
}
const monitorHits = computed(() => {
  const sc = proj.value?.screens
  if (!V9 || !sc) return []
  return props.desks.flatMap((d) => {
    const q = sc[d.strategyId]
    if (!q || q.length !== 4) return []
    const w = 200, h = 100
    const m = quadMatrix3d(w, h, [q[3], q[2], q[1], q[0]])
    const sym = deskShown(d.strategyId)
    return m ? [{ id: d.strategyId, label: sym ? `${sym} on the ${d.name} desk: show details on the main screen` : `${d.name} desk`, style: { left: '0px', top: '0px', width: w + 'px', height: h + 'px', transformOrigin: '0 0', transform: m } }] : []
  })
})
function openDesk(id: string) { if (props.detail && deskShown(id)) { pickDesk(id); return } deskId.value = id; emit('desk', id) }

/* ---- formatting ---- */
const usd0 = (v: number | null | undefined) => (v == null ? '—' : `$${Math.round(v).toLocaleString()}`)
const signedUsd = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}$${Math.abs(Math.round(v)).toLocaleString()}`)
const pct = (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(d)}%`
const tone = (v: number | null | undefined) => (v == null || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'up' : 'down')
const bp = (d: number) => `${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d * 100))} bp`
const dShort = (d: string | null) => { if (!d) return '—'; const t = new Date(d + 'T12:00:00Z'); return isNaN(+t) ? d : t.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' }) }
const arcFull = arc(0, 1)
const vixBands = bands(VIX_BANDS, VIX_RANGE[0], VIX_RANGE[1])
const fngBands = bands(FNG_BANDS, 0, 100)
const vixDeg = computed(() => (props.wall.baro?.vix ? needleDeg(frac(props.wall.baro.vix.v, VIX_RANGE[0], VIX_RANGE[1])) : -90))
const fngDeg = computed(() => (props.wall.baro?.fng ? needleDeg(frac(props.wall.baro.fng.v, 0, 100)) : -90))
const trailOf = (v: number[] | undefined) => { const pts = sparkPts(v ?? []); return pts ? { pts, y: pts.split(' ').at(-1)!.split(',')[1] } : null } // last ~14 stored values (journal), display only
const vixSpark = computed(() => trailOf(props.wall.baro?.vixTrail))
const fngSpark = computed(() => trailOf(props.wall.baro?.fngTrail))
const baroSub = computed(() => { const b = props.wall.baro; if (!b) return ''; return b.stocksAsOf && b.cryptoAsOf && b.stocksAsOf !== b.cryptoAsOf ? `stocks ${dShort(b.stocksAsOf)} close · crypto ${dShort(b.cryptoAsOf)}` : `as of ${dShort(b.stocksAsOf ?? b.cryptoAsOf)}` })
const baroLine = computed(() => { const b = props.wall.baro; if (!b) return []; return [{ k: 'S&P', chg: b.spx?.chg ?? null }, { k: 'NDX', chg: b.ndx?.chg ?? null }, { k: 'BTC', chg: b.btc?.chg ?? null }].filter((x) => x.chg != null) })
const baroNote = computed(() => { const h = props.wall.baro?.halving; return `Market journal · Yahoo, alternative.me${h?.daysToEntry != null ? ` · halving −500 d mark in ${h.daysToEntry} d (est.)` : ''} · watch only, not traded` })
/* ---- wall side panels: the portfolio steps through Day, Week, Month, Year, Total (3 s each); the right panel through
   Sectors, Market and Crypto (4 s each). A pointer over a panel holds it; reduced motion shows Day and Sectors only. ---- */
const PF_MS = 3000, R_MS = 4000
const hoverPf = ref(false), hoverR = ref(false)
const pfIx = ref(0), rIx = ref(0)
let pfTimer: ReturnType<typeof setInterval> | undefined, rTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  pfTimer = setInterval(() => { if (!hoverPf.value && !props.reduced) pfIx.value++ }, PF_MS)
  rTimer = setInterval(() => { if (!hoverR.value && !props.reduced) rIx.value++ }, R_MS)
})
onBeforeUnmount(() => { clearInterval(pfTimer); clearInterval(rTimer) })
const pfCur = computed(() => { const l = props.wall.pf?.periods; return l?.length ? l[pfIx.value % l.length] : null })
/** Dec 12 (v10): the portfolio as candles from the daily equity values (Today: the last days faded, today bright) */
const pfCdl = computed(() => {
  const cur = pfCur.value
  if (!R10 || !cur) return null
  const all = props.wall.pf?.periods?.find((x) => x.k === 'All')?.curve ?? []
  const day = cur.k === 'D'
  const src = day ? all.slice(-11) : cur.curve
  const ks = pfCandles(src)
  if (!ks.length) return null
  const lo = Math.min(...ks.map((k) => k.l)), hi = Math.max(...ks.map((k) => k.h)), sp = hi - lo || 1, y = (a: number) => 28 - ((a - lo) / sp) * 26
  const n = Math.max(ks.length, day ? 10 : 8), slot = 100 / n, w = slot * 0.62, x0 = 100 - ks.length * slot // few candles sit at the right
  return {
    base: y(src[0]).toFixed(2),
    k: ks.map((k, i) => { const t = y(Math.max(k.o, k.c)), b = y(Math.min(k.o, k.c)); return { x: +(x0 + (i + 0.5) * slot).toFixed(2), w: +w.toFixed(2), top: +t.toFixed(2), h: +Math.max(0.7, b - t).toFixed(2), hi: +y(k.h).toFixed(2), lo: +y(k.l).toFixed(2), up: k.c >= k.o, dim: day && i < ks.length - 1 } }),
  }
})
const pfSpark = computed(() => {
  const v = pfCur.value?.curve ?? []
  if (v.length < 2) return null
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1, y = (a: number) => 27 - ((a - lo) / sp) * 24
  const pts = v.map((a, i) => `${((i / (v.length - 1)) * 100).toFixed(1)},${y(a).toFixed(1)}`)
  return { line: pts.join(' '), area: `M0,30 L${pts.join(' L')} L100,30 Z`, base: y(v[0]).toFixed(1) }
})
const rPages = computed(() => { const m = props.wall.market; return ['sectors', ...(m && (m.spx || m.ndx || m.vix) ? ['market'] : []), ...(m && (m.fng || m.btc) ? ['crypto'] : [])] })
const rPage = computed(() => rPages.value[rIx.value % rPages.value.length])
const num = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
const statRow = (k: string, x: BaroStat | null | undefined, f: (v: number) => string, chg?: (x: BaroStat) => string | null) => {
  if (!x) return null
  const c = chg ? chg(x) : x.chg != null ? pct(x.chg, 1) : null
  return { k, v: f(x.v), chg: c ?? '', tone: x.chg != null && !chg ? tone(x.chg) : '' }
}
const mktRows = computed(() => {
  const m = props.wall.market
  if (!m) return []
  return [
    statRow('S&P 500', m.spx, (v) => num(v)), statRow('Nasdaq', m.ndx, (v) => num(v)), statRow('Dow', m.dji, (v) => num(v)),
    m.vix ? { k: 'VIX', v: num(m.vix.v, 1), chg: m.vix.chg != null ? pct(m.vix.chg, 0) : '', tone: m.vix.chg == null ? '' : m.vix.chg > 0 ? 'down' : 'up' } : null, // VIX up = more fear: shown in red
    statRow('10-yr', m.tnx, (v) => `${v.toFixed(2)}%`, (x) => (x.prev != null ? bp(x.v - x.prev) : null)),
    statRow('Dollar', m.dxy, (v) => num(v, 1)),
  ].filter((x): x is NonNullable<typeof x> => !!x)
})
const cryRows = computed(() => {
  const m = props.wall.market
  if (!m) return []
  return [
    statRow('Bitcoin', m.btc, (v) => usd0(v)), statRow('Ether', m.eth, (v) => usd0(v)),
    m.btc?.fromHigh != null ? { k: 'vs record', v: pct(m.btc.fromHigh, 0), chg: 'BTC', tone: 'down' } : null,
    m.halving ? { k: 'Halving', v: `${m.halving.daysToNext} d`, chg: 'est.', tone: '' } : null,
  ].filter((x): x is NonNullable<typeof x> => !!x)
})
const mFngDeg = computed(() => (props.wall.market?.fng ? needleDeg(frac(props.wall.market.fng.v, 0, 100)) : -90))
const secMax = computed(() => Math.max(0.01, ...(props.wall.sectors || []).map((s) => Math.abs(s.week))))
const tm = (t: number | null) => (t == null ? '—' : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
const scanLine = computed(() => (!props.scan.ok ? 'last watch step failed (last known list)' : props.scan.stale ? `delayed · as of ${tm(props.scan.lastAt)}` : `latest list ${tm(props.scan.lastAt)}`))
function spark(v: number[]) { const s = (v || []).filter(isFinite); if (s.length < 2) return 'M0 12 L100 12'; const lo = Math.min(...s), hi = Math.max(...s), sp = hi - lo || 1; return s.map((a, i) => `${i ? 'L' : 'M'}${((i / (s.length - 1)) * 100).toFixed(1)} ${(22 - ((a - lo) / sp) * 20).toFixed(1)}`).join(' ') }

/* ---- desk ranking: the busiest desks sit nearest the big screen; re-ranked only when a new watch step lands ---- */
let rankKey = '', rankIds: string[] = []
function rankedIds() {
  const set = props.desks.map((d) => d.strategyId).sort().join('|'), key = `${set}#${props.scan.lastAt ?? ''}`
  if (key !== rankKey) {
    rankKey = key
    const conf = (d: DeskState) => d.candidates.filter((c) => c.status === 'confirmed').length
    rankIds = props.desks.map((d, i) => ({ d, i })).sort((a, b) => b.d.opportunityCount - a.d.opportunityCount || conf(b.d) - conf(a.d) || (a.d.status === 'disabled' ? 1 : 0) - (b.d.status === 'disabled' ? 1 : 0) || a.i - b.i).map((x) => x.d.strategyId)
  }
  return rankIds
}

const lead = computed(() => leaderOf(props.deskHealth, props.desks)) // desk leader crown: best open paper P&L, only when up (display only)
const gridDesks = computed(() => rankedIds().map((id) => props.desks.find((d) => d.strategyId === id)!).filter(Boolean))

/* ---- layout ---- */
/** v5 (?room=v5), 3D only: the wall overlay's scale round its centre. The flat (tablet/phone, 2D) wall is unchanged. */
const WALL_V5_SCALE = 0.9
const wallStyle = computed(() => {
  if (cv.value && wallU.value) { // v11c: unrolled (each block is placed on the glass by curvePass)
    const s = unrollSize(wallU.value)
    return { left: '0px', top: '0px', width: s.w + 'px', height: s.h + 'px', fontSize: Math.max(9, Math.min(s.h / 15.5, s.w / 62)) + 'px' }
  }
  if (mode.value === '3d' && proj.value) {
    // v5: the 3D overlay about 10% smaller, centred on the projected screen (box and type scale together; same text)
    const p = proj.value.wall, k = V9 ? 1 : V5 ? WALL_V5_SCALE : 1
    const r = k === 1 ? p : { left: p.left + (p.width * (1 - k)) / 2, top: p.top + (p.height * (1 - k)) / 2, width: p.width * k, height: p.height * k }
    return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', fontSize: Math.max(9, Math.min(r.height / 15.5, r.width / 66)) + 'px' } // type follows the height, capped by the width (the taller v10 wall)
  }
  const w = size.value.w, h = flatWallH.value
  return { left: '0px', top: '0px', width: w + 'px', height: h + 'px', fontSize: Math.max(9, Math.min(13, w / 34)) + 'px' }
})
const rowsFit = computed(() => 11)
const flatWallH = computed(() => (props.swipe ? 200 : Math.min(220, Math.max(150, size.value.h * 0.34))))
/** Each pill is as wide as its monitor (projected), with type sized to that width. */
function tagStyle(id: string) {
  const p = proj.value?.desks[id]
  if (!p) return { display: 'none' }
  if (V9) { const f9 = Math.max(10, Math.min(18, p.w / 7.5)); return { left: p.x + 'px', top: p.y + 'px', width: Math.max(84, p.w) + 'px', fontSize: f9.toFixed(1) + 'px' } }
  const fs = Math.max(10, Math.min(17, p.w / 17))
  return { left: p.x + 'px', top: p.y + 'px', width: Math.max(120, p.w) + 'px', fontSize: fs.toFixed(1) + 'px' }
}

/* ---- desk monitors: each desk rotates through its own list (independent of the wall and of scans) ---- */
const ROT_MS = 7_000
const deskIx = ref<Record<string, number>>({})
const cur = (d: DeskState) => (d.candidates.length ? d.candidates[(deskIx.value[d.strategyId] ?? 0) % d.candidates.length] : null)
/** The stock named on a desk's 3D tag: in v5 the one its monitor shows now (shows, the monitor's own clock), else the 2D rotation's. */
const tagC = (d: DeskState) => { if (!V5) return cur(d); const sym = shows.value[d.strategyId]?.stock?.symbol; return (sym ? d.candidates.find((c) => c.symbol === sym) : undefined) ?? (d.candidates[0] ?? null) }
let rotTimer: any
const deskPhase: Record<string, number> = {}
/** Each desk turns on its own beat (staggered across the room), so monitors never all change at once. */
function rotate() {
  const n = Math.max(1, props.desks.length), now = Date.now()
  let next: Record<string, number> | null = null
  props.desks.forEach((d, i) => {
    const ph = Math.floor((now + (i * ROT_MS) / n) / ROT_MS)
    if (deskPhase[d.strategyId] === undefined) { deskPhase[d.strategyId] = ph; return }
    if (ph !== deskPhase[d.strategyId]) {
      deskPhase[d.strategyId] = ph
      if (d.candidates.length > 1) { next ??= { ...deskIx.value }; next[d.strategyId] = ((next[d.strategyId] ?? 0) + 1) % d.candidates.length }
    }
  })
  if (next) deskIx.value = next
}
function paint() {
  const s = scene.value
  if (!s) return
  if (V5) shows.value = showAll() // v5: what each desk shows now (its colour follows)
  for (const d of props.desks) {
    const cv = s.deskCanvases(d.strategyId)
    if (V5) paintShow(d)
    else if (cv.length) { const c = cur(d); drawDesk(cv, d, deskIx.value[d.strategyId] ?? 0, props.scan, c ? props.charts[c.symbol] ?? null : null); s.markScreens(d.strategyId) }
    s.setDeskLit(d.strategyId, d.status === 'opportunities' ? 1 : 0)
  }
}

/*
 * ---- v5 (?room=v5): each 3D monitor shows one stock of its desk's list at a time (deskShow: 6 s each, a 300 ms
 * cross-fade, one shared clock, each desk on its own phase; reduced motion: the first stock, still) and the desk's
 * colour follows that stock (its open P&L only when it has nothing to show). The 2D grid keeps its own 7 s rotation.
 * Flag off: none of this runs. ----
 */
const V5 = roomOptions().v5
/** v9 (the dec9e floor, default; ?room=v5 for the round-7b floor): FloorScene9, 2:1 monitors, strategy-ID tags. */
const V9 = room9()
const R10 = room10()
/** v11: the curved EXDAP floor (the ribbon replaces the ring) */
const R11 = room11()
/** the ribbon's box on the curved wall's centre face (the face is square to the camera, so a plain box) */
const ribbonStyle = computed(() => {
  if (cv.value && ribU.value) { const s = unrollSize(ribU.value); return { left: '0px', top: '0px', width: s.w + 'px', height: s.h + 'px', fontSize: Math.max(9, Math.min(s.h * 0.36, s.w / 70)).toFixed(1) + 'px' } }
  const q = proj.value?.sides?.ribbon
  if (!R11 || mode.value !== '3d' || !q || q.length !== 4) return null
  const xs = q.map((p) => p.x), ys = q.map((p) => p.y), l = Math.min(...xs), t = Math.min(...ys), w = Math.max(...xs) - l, h = Math.max(...ys) - t
  return { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px', fontSize: Math.max(9, Math.min(h * 0.36, w / 70)).toFixed(1) + 'px' }
})
/**
 * v11c: the curved LED wall (one cylinder fitted to the backdrop). The market wall and the ribbon are laid out "unrolled"
 * (x = arc length, y = height) and each content block (data-cv) is placed on the glass by curvePass every frame; the
 * panels (data-cf) get curved frames. The chart is cut into SLICES vertical strips, each on the glass, so it curves too.
 */
const cv = computed(() => (R11 && mode.value === '3d' ? proj.value?.sides?.cyl ?? null : null))
const wallU = computed<Unroll | null>(() => (cv.value ? { zone: cv.value.zones.wall, k: kAt(cv.value, 0), R: cv.value.R } : null))
const ribU = computed<Unroll | null>(() => (cv.value ? { zone: cv.value.zones.ribbon, k: kAt(cv.value, 0), R: cv.value.R } : null))
const wallEl = ref<HTMLElement | null>(null)
const ribEl = ref<{ $el: HTMLElement } | null>(null)
const SLICES = 12
const slices: HTMLCanvasElement[] = []
const allFrames = computed(() => { const o: Record<string, { d: string; kind: string }> = {}; for (const [src, fs] of Object.entries(curveFrames.value)) for (const [k, f] of Object.entries(fs)) o[src + ':' + k] = f; return o })
let stopCurve: (() => void) | null = null
let wasCurved = false
onMounted(() => {
  stopCurve = onCurveFrame(() => {
    const c = cv.value
    if (!c) { if (wasCurved) { curveReset(wallEl.value); curveReset(ribEl.value?.$el); wasCurved = false } setCurveFrames('wall', {}); setCurveFrames('ribbon', {}); return }
    wasCurved = true
    if (wallEl.value && wallU.value) {
      const f = curvePass(wallEl.value, c, wallU.value, 0, 0, 8)
      if (f.detail) { delete f.pf; delete f.mid; delete f.sec } // the stock detail covers the wall's own panels
      wallEl.value.classList.toggle('wd-open', !!f.detail)
      setCurveFrames('wall', f)
    }
    const rb = ribEl.value?.$el
    if (rb && ribU.value) setCurveFrames('ribbon', curvePass(rb, c, ribU.value, 0, 0, 12))
  })
})
onBeforeUnmount(() => { stopCurve?.(); setCurveFrames('wall', {}); setCurveFrames('ribbon', {}) })
/** copy the chart canvas into its curved slices (and, during a timeframe change, blend the old picture out) */
let blendRaf = 0
function blitSlices(ghost: HTMLCanvasElement | null) {
  const c = cc.value
  if (!cv.value || !c) return
  cancelAnimationFrame(blendRaf)
  const n = SLICES, sw = c.width / n
  const draw = (q: number) => {
    for (let i = 0; i < n; i++) {
      const s = slices[i]
      if (!s) continue
      const w = Math.max(1, Math.round(sw)), h = c.height
      if (s.width !== w || s.height !== h) { s.width = w; s.height = h }
      const x = s.getContext('2d')!
      x.clearRect(0, 0, w, h)
      if (ghost && q < 1) { x.globalAlpha = 1 - q; x.drawImage(ghost, i * sw, 0, sw, h, 0, 0, w, h) }
      x.globalAlpha = ghost ? q : 1
      x.drawImage(c, i * sw, 0, sw, h, 0, 0, w, h)
      x.globalAlpha = 1
    }
  }
  if (!ghost) { draw(1); return }
  const t0 = performance.now()
  const step = (now: number) => { const q = Math.min(1, (now - t0) / XFADE_MS), e = q < 0.5 ? 2 * q * q : 1 - (-2 * q + 2) ** 2 / 2; draw(e); if (q < 1) blendRaf = requestAnimationFrame(step) }
  blendRaf = requestAnimationFrame(step)
}
const ribbonIdx = computed(() => TICKER_INDICES.map((x) => ({ label: x.label, change: props.charts[x.symbol]?.change ?? null })))
const shows = shallowRef<Record<string, DeskShow>>({})
/** A stock's day change as the monitor shows it: its chart's 1-day change, else the sector map's day value. */
const dayOf = (sym: string) => props.charts[sym]?.change ?? props.bySymbol?.[sym]?.day ?? null
function showAll(now = Date.now()) {
  const o: Record<string, DeskShow> = {}, n = props.desks.length
  props.desks.forEach((d, i) => { const list = deskShowStocks(d.candidates, dayOf); o[d.strategyId] = deskShowAt(V9 && props.boards?.[d.strategyId] ? [{ symbol: BOARD, day: null }, ...list] : list, now, { reduced: props.reduced, phaseMs: deskShowPhase(i, n), fallbackPnl: props.deskPnl?.[d.strategyId] }) })
  return o
}
/** Repaint key: a desk's canvas is redrawn only when what it shows (or its fade step) changes. */
const showKey = (x: DeskShow | undefined) => (x ? `${x.stock?.symbol ?? ''}>${x.prev?.symbol ?? ''}:${Math.round(x.fade * 8)}:${x.tone}` : '')
function paintShow(d: DeskState) { perfTime('desk paint', () => paintShow0(d)) }
/** Dec 11: what each monitor last showed; a paint whose content is unchanged is skipped (each repaint is a chart draw and a texture upload). */
const painted = new Map<string, string>()
function paintKey(d: DeskState, cur: ShownStock | null, prev: ShownStock | null, fade: number) {
  const c = cur?.c as any, ch = cur?.chart as any
  return [d.status, d.name, d.opportunityCount, d.candidates.length, props.scan.ok, props.scan.stale, props.scan.marketOpen, c?.symbol, c?.price, c?.met, cur?.day, ch?.last, ch?.bars?.length, ch?.change, prev?.c?.symbol, fade.toFixed(2)].join('|')
}
function paintShow0(d: DeskState) {
  const s = scene.value, cv = s?.deskCanvases(d.strategyId) ?? []
  if (s && 'drawDesk' in s) { // the worker floor draws its own monitors from the same data
    const x = shows.value[d.strategyId]
    if (x?.stock?.symbol === BOARD) { const b = props.boards?.[d.strategyId]; if (!b) return; const key = 'B|' + boardKey(b); if (painted.get(d.strategyId) === key) return; painted.set(d.strategyId, key); s.drawBoard(d.strategyId, b); return }
    const shown = (sym: string | undefined): ShownStock | null => { const c = sym ? d.candidates.find((k) => k.symbol === sym) : undefined; return c ? { c, day: dayOf(c.symbol), chart: props.charts[c.symbol] ?? null } : null }
    const cur = shown(x?.stock?.symbol), prev = shown(x?.prev?.symbol), key = paintKey(d, cur, prev, x?.fade ?? 0)
    if (painted.get(d.strategyId) === key) return
    painted.set(d.strategyId, key)
    s.drawDesk(d.strategyId, d, props.scan, cur, prev, x?.fade ?? 0)
    return
  }
  if (!s || !cv.length) return
  const x = shows.value[d.strategyId], ids = rankedIds()
  const shown = (sym: string | undefined): ShownStock | null => { const c = sym ? d.candidates.find((k) => k.symbol === sym) : undefined; return c ? { c, day: dayOf(c.symbol), chart: props.charts[c.symbol] ?? null } : null }
  const up = deskUpCount(deskShowStocks(d.candidates, dayOf))
  if (V9 && x?.stock?.symbol === BOARD) { const b = props.boards?.[d.strategyId]; if (b) { drawBoard9(cv[0], b); s.markScreens(d.strategyId) } return }
  if (V9) { drawDeskV9(cv[0], d, props.scan, shown(x?.stock?.symbol), shown(x?.prev?.symbol), x?.fade ?? 0); s.markScreens(d.strategyId); return }
  drawDeskV5(cv, d, props.scan, shown(x?.stock?.symbol), shown(x?.prev?.symbol), x?.fade ?? 0, { tier: deskTier(Math.max(0, ids.indexOf(d.strategyId)), ids.length), pnl: props.deskPnl?.[d.strategyId] ?? null, ...up })
  s.markScreens(d.strategyId)
}
/** The v5 clock (every 50 ms while visible): repaint only the desks whose shown stock or fade step moved. */
function tickShow() {
  if (!scene.value) return
  const next = showAll(), old = shows.value
  const moved = props.desks.filter((d) => showKey(next[d.strategyId]) !== showKey(old[d.strategyId]))
  if (!moved.length) return
  shows.value = next
  for (const d of moved) paintShow(d)
}

/* ---- wall chart (candles + volume) ---- */
function drawChart() { perfTime('wall chart', drawChart0) }
function drawChart0() {
  const c = cc.value, ch = props.wall.chart
  if (!c || !ch) return
  const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1)
  // a new timeframe of the same chart: the old picture stays on a ghost canvas and fades out while the new one fades in
  const g = cg.value, xfade = !!g && !!drawnKey && drawnKey !== ch.key && baseOf(drawnKey) === baseOf(ch.key) && c.width > 10 && !props.reduced
  if (g && xfade) { g.width = c.width; g.height = c.height; g.getContext('2d')!.drawImage(c, 0, 0) }
  drawnKey = ch.key
  c.width = Math.max(10, Math.round(r.width * dpr)); c.height = Math.max(10, Math.round(r.height * dpr))
  if (g && xfade) {
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: XFADE_MS, easing: 'ease-in-out', fill: 'forwards' })
    c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: XFADE_MS, easing: 'ease-in-out' })
  }
  drawCandles(c, { ...ch, liq: liquidityOn.value }, { dpr, glow: mode.value === '3d' }) // LQ-17: the estimated liquidity map when it is on; the 3D wall's candles glow softly; the flat (tablet/phone) chart is unchanged
  if (cv.value) nextTick(() => blitSlices(g && xfade ? g : null)) // v11c: the chart's curved slices
}
watch(() => props.wall.chart?.key, () => nextTick(drawChart))
watch(() => props.wall.chart?.candles?.length, () => nextTick(drawChart))
watch(cc, () => nextTick(drawChart))
watch(liquidityOn, () => nextTick(drawChart))

/* ---- scene ---- */
let ro: ResizeObserver | null = null
function measure() {
  const b = box.value; if (!b) return
  size.value = { w: b.clientWidth, h: b.clientHeight }
  if (scene.value) { scene.value.setSize(b.clientWidth, b.clientHeight); proj.value = scene.value.project() }
  nextTick(drawChart)
}
async function boot() {
  if (scene.value || mode.value !== '3d' || !gl.value) return
  try {
    let s: FloorScene | FloorScene9 | Floor9Proxy
    if (V9) {
      // Dec 11: the floor renders in a worker when the browser can (the page's work never stalls the ticker); else on the page as before
      let s9: FloorScene9 | Floor9Proxy | null = null
      const px = await import('../../lib/floor/floor9Proxy')
      if (px.Floor9Proxy.supported()) {
        if (scene.value || mode.value !== '3d' || !gl.value) return
        const w = new px.Floor9Proxy(gl.value, props.reduced)
        try { await w.ready; s9 = w } catch (e) { console.warn('[floor] worker floor failed, rendering on the page', e); w.dispose() }
      }
      if (!s9) {
        const mod = await import('../../lib/floor/scene9')
        if (!mod.FloorScene9.supported()) { failed.value = true; return }
        if (scene.value || mode.value !== '3d' || !gl.value) return
        const p = new mod.FloorScene9(gl.value, props.reduced)
        try { await p.ready } catch (e) { p.dispose(); throw e }
        s9 = p
      }
      if (scene.value || mode.value !== '3d' || !gl.value) { s9.dispose(); return }
      s = s9
    } else {
      const mod = await import('../../lib/floor/scene')
      if (!mod.FloorScene.supported()) { failed.value = true; return }
      if (scene.value || mode.value !== '3d' || !gl.value) return // the floor went flat (tablet/phone) while the scene code loaded: no hidden 3D
      s = new mod.FloorScene(gl.value, props.reduced)
    }
    s.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); failed.value = true; s.stop() })
    scene.value = s
    painted.clear(); s.setDesks(rankedIds())
    s.setInset(props.inset ?? 1)
    s.setTicker(ticker.value)
    s.setSkyline(skyline.value)
    s.setDeskTones(tones.value)
    if (V5) s.setDeskGlow(Object.fromEntries(Object.entries(health.value).map(([k, v]) => [k, v.k])))
    if (towers.value) s.setTowers(towers.value)
    measure(); paint()
    if (!document.hidden) s.start()
  } catch (e) { console.warn('[floor] 3D scene failed to start, using the 2D layout', e); failed.value = true }
}
/* ---- the ceiling ticker: indices (header), breadth and sectors, all from data already here (closed market: a LAST CLOSE tag, from scan.marketOpen, the same state as the 'Market closed' line); redrawn only on change ---- */
const ticker = computed(() => {
  const base = { indices: TICKER_INDICES.map((x) => ({ label: x.label, change: props.charts[x.symbol]?.change })), sectors: props.wall.sectors, bySymbol: props.bySymbol, closed: !props.scan.marketOpen }
  // v9 (Dec 9, t2914u): real headlines + key events first, index levels a small minority; the older generic list for ?room=v5 and when there is no feed
  return V9 && props.feed ? tickerFeed({ ...base, ...props.feed }) : tickerItems(base)
})
watch(() => tickerKey(ticker.value), () => scene.value?.setTicker(ticker.value))
/* ---- LQ-15: the news ribbon carries news stories only (our stocks first, then market-wide news); the 3D ring above keeps the mixed list ---- */
const ribbonStories = computed(() => (V9 && props.feed ? newsRibbon({ news: props.feed.news, market: props.feed.market, wide: props.feed.wide ?? [], held: props.feed.held, watched: props.feed.watched, now: props.feed.now, ai: props.feed.ai ?? [] }) : null))
/* ---- the skyline's data windows: 8 sectors, each window one of its stocks (up/down/flat), same data; rewritten only on change ---- */
const skyline = computed(() => skylineBuildings({ sectors: props.wall.sectors || [], bySymbol: props.bySymbol }))
watch(() => skylineKey(skyline.value), () => scene.value?.setSkyline(skyline.value))
/* ---- v5: the two towers' data windows (one column per sector, one window per stock), same per-symbol data, read only; shown on the round-5 towers ---- */
const towers = computed(() => (V5 ? towerWindows({ bySymbol: props.bySymbol }) : null))
watch(() => (towers.value ? towerKey(towers.value) : ''), () => { if (towers.value) scene.value?.setTowers(towers.value) })
/* ---- per-desk tone: each desk's resting red/green from its strategy's open P&L (no position = flat) ---- */
// v5 (Jeremy, Dec 4): the underglow = the strategy's health on its current open trades (net open P&L / cost), steady,
// brightness by the amount; the monitor's header still follows the shown stock. Flag off: open P&L sign as before.
const health = computed(() => { const t: Record<string, { tone: DeskTone; k: number }> = {}; if (V5) for (const d of props.desks) t[d.strategyId] = healthGlow(props.deskHealth?.[d.strategyId] ?? null); return t })
const tones = computed(() => { const t: Record<string, DeskTone> = {}; for (const d of props.desks) t[d.strategyId] = V5 ? health.value[d.strategyId]?.tone ?? 'flat' : deskTone(props.deskPnl?.[d.strategyId]); return t })
watch(() => Object.entries(health.value).map(([k, v]) => `${k}:${v.k.toFixed(3)}`).join('|'), () => scene.value?.setDeskGlow(Object.fromEntries(Object.entries(health.value).map(([k, v]) => [k, v.k]))))
watch(() => Object.entries(tones.value).map((e) => e.join(':')).join('|'), () => scene.value?.setDeskTones(tones.value))
watch(() => props.inset, (v) => { if (scene.value) { scene.value.setInset(v ?? 1); proj.value = scene.value.project() } })
watch(() => props.desks.map((d) => d.strategyId).join('|') + '#' + (props.scan.lastAt ?? ''), () => { painted.clear(); if (scene.value) { scene.value.setDesks(rankedIds()); proj.value = scene.value.project() } paint() })
watch(() => props.desks.map((d) => `${d.strategyId}:${d.status}:${d.candidates.map((c) => `${c.symbol}${c.met}${c.price}`).join(',')}`).join('|'), paint)
watch(deskIx, paint)
watch(() => Object.entries(props.boards ?? {}).map(([k, b]) => k + ':' + boardKey(b)).join('#'), () => paint())
// ask for the candles of what each desk shows now and next, and repaint when they arrive
const shownSyms = computed(() => props.desks.flatMap((d) => { const n = d.candidates.length; if (!n) return []; const i = V5 ? Math.max(0, shows.value[d.strategyId]?.index ?? 0) : deskIx.value[d.strategyId] ?? 0; return [d.candidates[i % n].symbol, d.candidates[(i + 1) % n].symbol] })) // v5: the 3D monitors' stock
watch(shownSyms, (v) => emit('need', [...new Set(v)]), { immediate: true })
watch(() => shownSyms.value.map((s) => (props.charts[s] ? s : '')).join(','), paint)
watch(mode, (m) => { if (m === '3d') nextTick(boot); else { scene.value?.dispose(); scene.value = null } nextTick(measure) })
function onVis() { if (document.hidden) scene.value?.stop(); else scene.value?.start() }

/** Desks with new opportunities: their label glows and their lights flash. */
function flash(targets: string[]) {
  for (const id of targets) {
    hitSet.value = new Set([...hitSet.value, id]); setTimeout(() => { const n = new Set(hitSet.value); n.delete(id); hitSet.value = n }, 1600)
    scene.value?.flashDesk(id)
  }
}
/** A desk whose strategy entered a trade: its pill glows brighter and its desk lights give a stronger pulse. */
function trade(targets: string[]) {
  for (const id of targets) {
    if (!props.desks.some((d) => d.strategyId === id)) continue
    dealSet.value = new Set([...dealSet.value, id]); setTimeout(() => { const n = new Set(dealSet.value); n.delete(id); dealSet.value = n }, 3200)
    scene.value?.tradeDesk(id)
  }
}
defineExpose({ flash, trade, frames: () => scene.value?.frames ?? 0, lite: () => !!scene.value?.lite, stats: () => { const r = scene.value?.renderer.info.render; return r ? { calls: r.calls, triangles: r.triangles } : null } })

let upT = 0
onBeforeUpdate(() => { upT = performance.now() })
onUpdated(() => perfAdd('floor render', performance.now() - upT))
onMounted(() => {
  ro = new ResizeObserver(measure); ro.observe(box.value!)
  measure(); boot()
  rotTimer = setInterval(() => { if (!document.hidden) perfTime('desk timer', () => { if (V5) tickShow(); else rotate() }) }, 1000) // Dec 11: v5/v9 use tickShow only (rotate() changed deskIx, whose watcher repainted all 12 monitors every 1-2 s) // Dec 11: once a second (no cross-fades any more; was 50 ms)
  document.addEventListener('visibilitychange', onVis)
})
onBeforeUnmount(() => { ro?.disconnect(); clearInterval(rotTimer); document.removeEventListener('visibilitychange', onVis); scene.value?.dispose() })
</script>

<style scoped>
.tf { position: absolute; overflow: hidden; }
/* phone: the wall, then the strategies as one row you swipe side to side (the page itself scrolls vertically) */
.tf.swipe { overflow: visible; }
.swipe .tf-wall { position: relative; }
.swipe .tf-grid { position: relative; display: flex; gap: 8px; margin-top: 8px; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; padding-bottom: 2px; }
.swipe .tf-grid::-webkit-scrollbar { display: none; }
.swipe .tf-cell { flex: 0 0 calc(50% - 4px); scroll-snap-align: start; min-height: 96px; }
.tf-gl { position: absolute; inset: 0; }
/* v9 desk-monitor hit areas (t2916u): invisible, laid on each monitor's projected quad by a matrix3d */
.tf-mhit { position: absolute; z-index: 2; padding: 0; border: 0; background: transparent; cursor: pointer; border-radius: 4px; }
.tf-mhit:hover, .tf-mhit:focus-visible { outline: none; box-shadow: inset 0 0 0 2px rgba(141,255,184,.55), inset 0 0 1.4em rgba(92,255,152,.18); }
.tf-gl :deep(.tf-canvas) { display: block; }
.tf-ribbon { position: absolute; z-index: 2; }
/* v11c: the curved wall. Unrolled containers are invisible; their data-cv blocks are placed on the glass; frames are the SVG */
.tf-frames { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; overflow: visible; }
.tf-frames .cvf { fill: url(#cvfFill); stroke: rgba(92,255,152,.24); stroke-width: 1; stroke-linejoin: round; filter: drop-shadow(0 0 6px rgba(31,166,78,.12)); }
.tf-frames .cvf.ribbon { fill: url(#cvfRib); stroke: rgba(92,255,152,.28); }
.tf-frames .cvf.lane { stroke: rgba(92,255,152,.22); }
.tf-frames .cvf.detail { fill: #03100a; fill-opacity: .97; stroke: rgba(92,255,152,.3); }
/* the stock detail open on the curved wall: the wall's own panels (and their blocks) step back underneath it */
.tf.r11 .cv-on.wd-open > .tw-pf [data-cv], .tf.r11 .cv-on.wd-open > .tw-mid [data-cv], .tf.r11 .cv-on.wd-open > .tw-sec [data-cv] { visibility: hidden; }
.tf.r11 .cv-on.tf-wall { gap: .7em; overflow: visible; padding: 0; border: 0; } /* the panels fill the zone edge to edge, like the wings: one top line, one bottom line */
.tf.r11 .cv-on .tw-pf, .tf.r11 .cv-on .tw-mid, .tf.r11 .cv-on .tw-sec { background: none; border-color: transparent; box-shadow: none; overflow: visible; }
.tw-slice { position: absolute; top: 0; height: 100%; display: block; }
.tw-empty { height: 100%; display: flex; align-items: center; justify-content: center; } .tw-loading { font-size: .85em; letter-spacing: .12em; text-transform: uppercase; color: #8FA396; }
.cv-on .tw-per, .cv-on .tw-news { animation-name: twfade; } /* their usual soft entrance moves them (transform): on the glass only fade */
@keyframes twfade { from { opacity: .3; } to { opacity: 1; } }
.tf-wall { position: absolute; z-index: 2; display: grid; grid-template-columns: 22% 1fr 21%; gap: 0; color: #EDF5EF; overflow: hidden; border-radius: .3em; }
.flat .tf-wall { border: 1px solid rgba(62,214,122,.28); background: linear-gradient(180deg, rgba(8,26,15,.95), rgba(4,14,8,.95)); box-shadow: 0 0 22px rgba(31,166,78,.15); }
.tf-wall > div { padding: .7em .9em; min-width: 0; overflow: hidden; }
.tw-pf, .tw-sec { background: rgba(3,12,7,.55); }
.tw-pf { border-right: 1px solid rgba(62,214,122,.22); cursor: pointer; }
.tw-sec { border-left: 1px solid rgba(62,214,122,.22); }
/* 3D: the wall reads as a bright glass display: three glass panels with fine glowing edges and crisp, glowing type
   (the overlay box itself is unchanged, so it stays exactly inside the 3D frame; tablets/phones use .flat and are untouched) */
.tf:not(.flat) .tf-wall { gap: .55em; padding: .55em; background: linear-gradient(180deg, rgba(20,60,36,.32), rgba(3,14,8,.18) 60%, rgba(10,40,22,.28)); box-shadow: inset 0 0 3em rgba(62,214,122,.14); }
.tf:not(.flat) .tf-wall::before { content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 1; background: linear-gradient(115deg, rgba(220,255,235,.07) 0%, rgba(220,255,235,.025) 28%, transparent 42%); }
.tf:not(.flat) .tf-wall > div { padding: .6em .85em; border-radius: .45em; border: 1px solid rgba(92,255,152,.32); background: linear-gradient(180deg, rgba(10,36,20,.62), rgba(3,15,8,.58)); box-shadow: inset 0 1px 0 rgba(200,255,220,.10), inset 0 0 1.6em rgba(62,214,122,.10), 0 0 .9em rgba(62,214,122,.12); }
.tf:not(.flat) .tw-lbl { color: #9DFFC4; opacity: .85; font-weight: 600; letter-spacing: .08em; gap: .6em; white-space: nowrap; }
.tf:not(.flat) .tw-big { color: #F4FFF8; text-shadow: 0 0 .3em rgba(92,255,152,.55), 0 0 .9em rgba(62,214,122,.3); }
.tf:not(.flat) .tw-rows span, .tf:not(.flat) .tw-sub, .tf:not(.flat) .tw-foot { color: #A9C7B4; }
.tf:not(.flat) .tw-rows b { color: #EDFFF3; }
.tf:not(.flat) .up { color: #5cff98; text-shadow: 0 0 .45em rgba(62,214,122,.65); }
.tw-rows b.down { color: #FF8A94; } .tf:not(.flat) .tw-rows b.down { color: #ff6b78; text-shadow: 0 0 .45em rgba(255,77,90,.5); } .tw-rows b.up { color: #5cff98; } /* round 7: Today, Open P&L, Realized, Since start in red/green */
.tf:not(.flat) .tw-ch b { font-size: 1.9em; color: #F4FFF8; text-shadow: 0 0 .3em rgba(92,255,152,.5); }
.tf:not(.flat) .tw-chg { font-size: 1.35em; font-weight: 700; } .tf:not(.flat) .tw-px { color: #EDFFF3; }
.tf:not(.flat) .tw-tf { color: #9DFFC4; border-color: rgba(92,255,152,.4); }
.tf:not(.flat) .tw-sn { color: #DDEFE3; }
.tf:not(.flat) .tw-srow { line-height: 1.3; }
.tf:not(.flat) .tw-bar { background: rgba(157,255,196,.08); } .tf:not(.flat) .tw-bar i.up { background: linear-gradient(90deg, #3ED67A, #9DFFC4); box-shadow: 0 0 .5em rgba(92,255,152,.7); }
.tf:not(.flat) .tw-pf { border-right: 1px solid rgba(92,255,152,.32); } .tf:not(.flat) .tw-sec { border-left: 1px solid rgba(92,255,152,.32); }
.tw-lbl { font-size: .72em; letter-spacing: .12em; text-transform: uppercase; color: #8FA396; }
.tw-big { font-size: 2.1em; font-weight: 700; letter-spacing: -.02em; line-height: 1.15; margin: .1em 0 .25em; }
.tw-rows { display: grid; grid-template-columns: 1fr; gap: .18em; font-size: .9em; }
.tw-rows > div { display: flex; justify-content: space-between; gap: .5em; } .tw-rows span { color: #8FA396; } .tw-rows small { font-weight: 400; }
.tw-mid { position: relative; display: flex; flex-direction: column; cursor: pointer; }
.tw-chart { display: flex; flex-direction: column; height: 100%; }
.tw-ch { display: flex; align-items: baseline; gap: .5em; white-space: nowrap; }
.tw-ch b { font-size: 1.6em; letter-spacing: -.01em; } .tw-sub { color: #8FA396; font-size: .9em; overflow: hidden; text-overflow: ellipsis; } .tw-tf { font-size: .72em; color: #8FA396; border: 1px solid rgba(143,163,150,.35); border-radius: .4em; padding: 0 .35em; }
.tw-px { font-size: 1.25em; font-weight: 600; } .tw-chg { font-size: 1.05em; font-weight: 600; }
.tw-cv { position: relative; flex: 1; min-height: 0; margin-top: .35em; } .tw-cv .tw-canvas { position: absolute; inset: 0; width: 100%; height: 100%; } .tw-ghost { pointer-events: none; opacity: 0; } /* Dec 11: the previous timeframe, fading out over the new one */
.tw-foot { font-size: .7em; color: #8FA396; margin-top: .2em; display: flex; gap: .6em; align-items: center; min-width: 0; }
.tw-note { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-news p { font-size: 1.35em; line-height: 1.3; margin: .45em 0; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.tw-dir { display: inline-block; width: .7em; height: .7em; margin-right: .4em; vertical-align: .05em; } .tw-dir.bullish { fill: #3ED67A; } .tw-dir.bearish { fill: #E8858F; }
.tw-empty { color: #8FA396; display: grid; place-items: center; height: 100%; }
.tw-status { position: absolute; right: .8em; bottom: .5em; font-size: .72em; color: #E8A0A8; background: rgba(40,8,12,.6); border-radius: .4em; padding: .1em .5em; }
.tw-status.inl { position: static; flex: 0 1 auto; font-size: 1em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 55%; }
.tw-srow { display: grid; grid-template-columns: 1fr auto 2.6em; align-items: center; gap: .5em; font-size: .82em; line-height: 1.38; }
.tw-sn { color: #C9D6CD; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-bar { height: .28em; background: rgba(255,255,255,.06); border-radius: 1em; overflow: hidden; } .tw-bar i { display: block; height: 100%; } .tw-bar i.up { background: #3ED67A; } .tw-bar i.down { background: #E8858F; }
.up { color: #3ED67A; } .down { color: #E8858F; }
/* wall side panels (Dec 12): portfolio periods and the right panel's pages; each change fades in */
.tw-pf, .tw-sec { display: flex; flex-direction: column; }
.tw-tfs { display: inline-flex; gap: .2em; font-size: .78em; font-weight: 700; align-self: center; } .tw-tfs i { font-style: normal; padding: .05em .45em; border-radius: .35em; color: #8FA396; border: 1px solid rgba(143,163,150,.3); transition: background .3s, color .3s; } .tw-tfs i.on { color: #04120A; background: #8dffb8; border-color: #8dffb8; box-shadow: 0 0 .5em rgba(92,255,152,.45); }
.tw-pk { display: flex; gap: .25em; letter-spacing: .04em; } .tw-pk i { font-style: normal; padding: 0 .3em; border-radius: .3em; opacity: .55; } .tw-pk i.on { opacity: 1; color: #04120A; background: #8dffb8; }
.tw-per { animation: twsoft .5s ease-out both; } @keyframes twsoft { from { opacity: .3; transform: translateY(.12em); } to { opacity: 1; transform: none; } } /* a soft change, never a blink to empty */
.tw-pchg { font-size: 1.35em; font-weight: 700; line-height: 1.1; } .tw-pchg small { font-size: .7em; font-weight: 600; margin-left: .45em; }
.tw-plbl { font-size: .74em; color: #8FA396; margin-top: .1em; }
.tw-pspark { width: 100%; height: 2.6em; margin: .35em 0 .45em; display: block; overflow: visible; }
.tw-pspark polyline { fill: none; stroke: #8FA396; stroke-width: 1.6; vector-effect: non-scaling-stroke; } .tw-pspark .ar { fill: rgba(143,163,150,.12); }
.tw-pspark.up polyline { stroke: #3ED67A; } .tw-pspark.up .ar { fill: rgba(62,214,122,.14); } .tw-pspark.down polyline { stroke: #E8858F; } .tw-pspark.down .ar { fill: rgba(232,133,143,.13); }
.tw-pcdl g line { stroke-width: 1.2; vector-effect: non-scaling-stroke; } .tw-pcdl .u line { stroke: #3ED67A; } .tw-pcdl .u rect { fill: #3ED67A; } .tw-pcdl .d line { stroke: #E8858F; } .tw-pcdl .d rect { fill: #E8858F; } .tw-pcdl .dim { opacity: .4; }
.tf:not(.flat) .tw-pcdl .u rect { fill: #5cff98; filter: drop-shadow(0 0 1.5px rgba(92,255,152,.6)); } .tf:not(.flat) .tw-pcdl .d rect { fill: #ff6b78; }
.tw-pspark .bl { stroke: rgba(221,239,227,.25); stroke-width: 1; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; }
.tf:not(.flat) .tw-pspark.up polyline { stroke: #5cff98; filter: drop-shadow(0 0 2px rgba(92,255,152,.6)); } .tf:not(.flat) .tw-pspark.down polyline { stroke: #ff6b78; }
.tf:not(.flat) .tw-pchg.up { color: #5cff98; text-shadow: 0 0 .4em rgba(92,255,152,.45); } .tf:not(.flat) .tw-pchg.down { color: #ff6b78; }
.tf:not(.flat) .tw-plbl { color: #A9C7B4; }
.tw-pg { flex: 1; min-height: 0; animation: twsoft .5s ease-out both; }
.tw-mkt { display: grid; gap: .12em; align-content: start; }
.tw-mrow { display: grid; grid-template-columns: 1fr auto 3.4em; align-items: baseline; gap: .5em; font-size: .86em; line-height: 1.45; } .tw-mrow b { font-weight: 600; } .tw-mrow > span:last-child { text-align: right; font-size: .92em; }
.tf:not(.flat) .tw-mrow b { color: #EDFFF3; }
.tw-cry { display: flex; flex-direction: column; gap: .2em; } .tw-cry .tb-g { margin-bottom: .1em; } .tw-cry .tb-dial { max-height: 3.6em; } .tw-cry .tb-v { font-size: 1.5em; }
.tw-dots { display: flex; justify-content: center; gap: .35em; padding-top: .3em; } .tw-dots i { width: .38em; height: .38em; border-radius: 1em; background: rgba(157,255,196,.22); } .tw-dots i.on { background: #8dffb8; box-shadow: 0 0 .4em rgba(92,255,152,.6); }
@media (prefers-reduced-motion: reduce) { .tw-per, .tw-pg { animation: none; } }
/* each new wall item fades in on mount (a CSS animation: nothing to get stuck half-way) */
.tw-news { animation: twin .5s ease-out both; } .tw-chart { animation: twsoft .45s ease-out both; } /* Dec 12: charts change every 4-5 s: a soft change, never a blink to empty */ @keyframes twin { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .tw-news, .tw-chart { animation: none; } }
/* market barometer card (display only): two half dials (VIX, crypto Fear & Greed) and the key day moves */
.tw-baro { display: flex; flex-direction: column; height: 100%; animation: twin .5s ease-out both; container-type: inline-size; }
.tb-line { display: none; gap: .7em; white-space: nowrap; overflow: hidden; } .tb-line b { font-weight: 600; }
/* a narrow wall (tablet / phone): the two dials and one compact line of day moves instead of the stats column */
@container (max-width: 340px) { .tw-baro .tb-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .tw-baro .tb-rows { display: none; } .tw-baro .tw-note { display: none; } .tw-baro .tb-line { display: flex; font-size: 1.2em; } }
.tw-baro .tw-ch { flex-wrap: wrap; row-gap: 0; } .tw-baro .tw-ch b { font-size: 1.35em; } .tf:not(.flat) .tw-baro .tw-ch b { font-size: 1.5em; }
.tb-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.35fr); gap: .6em; align-items: center; margin-top: .2em; }
.tb-z { font-size: .78em; color: #C9D6CD; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; } .tb-z.hot { color: #E8858F; } .tf:not(.flat) .tb-z.hot { color: #ff6b78; }
.tb-g { display: flex; flex-direction: column; align-items: center; min-width: 0; min-height: 0; text-align: center; }
.tb-g .tw-lbl { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.tb-dial { width: 100%; max-height: 4.5em; overflow: visible; }
/* the extreme-fear chip takes the mini trail's place (it overlapped the footnote when both were shown) */
.tb-g:has(.tb-streak) .tb-spark { display: none; }
.tb-g .tb-spark { height: .8em; }
/* extreme-fear day: the chip needs the footnote's line and both mini trails give way (they overlapped each other on the barometer) */
.tw-baro:has(.tb-streak) .tb-spark { display: none; }
.tw-baro:has(.tb-streak) .tw-note { visibility: hidden; }
.tb-track { fill: none; stroke: rgba(157,255,196,.07); stroke-width: 12; }
.tb-band { fill: none; stroke-width: 7; }
.tb-band.calm2 { stroke: #3ED67A; } .tb-band.calm { stroke: #1FA64E; } .tb-band.mid { stroke: #8FA396; opacity: .7; } .tb-band.warn { stroke: #E8858F; opacity: .55; } .tb-band.hot { stroke: #E8858F; }
.tf:not(.flat) .tb-band { filter: drop-shadow(0 0 2px rgba(92,255,152,.35)); } .tf:not(.flat) .tb-band.hot, .tf:not(.flat) .tb-band.warn { filter: drop-shadow(0 0 2px rgba(255,107,120,.45)); }
.tb-needle { transform-box: view-box; transform-origin: 60px 60px; transition: transform 1.2s cubic-bezier(.2,.8,.2,1); animation: tbsweep 1.6s cubic-bezier(.2,.8,.2,1) both; }
@keyframes tbsweep { from { transform: rotate(-90deg); } }
.tb-needle line { stroke: #EDF5EF; stroke-width: 2.6; stroke-linecap: round; } .tb-needle circle { fill: #EDF5EF; }
.tf:not(.flat) .tb-needle { filter: drop-shadow(0 0 2.5px rgba(157,255,196,.85)); }
.tb-v { font-size: 1.75em; font-weight: 700; line-height: 1; margin-top: -.15em; letter-spacing: -.02em; } .tb-v small { font-size: .5em; font-weight: 500; color: #A9C7B4; }
.tf:not(.flat) .tb-v { color: #F4FFF8; text-shadow: 0 0 .3em rgba(92,255,152,.5); }
.tb-g.extreme .tb-dial { filter: drop-shadow(0 0 5px rgba(232,133,143,.5)); animation: tbpulse 2.6s ease-in-out infinite; } @keyframes tbpulse { 50% { opacity: .75; } }
.tb-rows { display: grid; gap: .14em; font-size: .84em; min-width: 0; } .flat .tb-rows { font-size: .74em; }
.tb-rows > div { display: flex; justify-content: space-between; gap: .5em; white-space: nowrap; } .tb-rows span { color: #8FA396; overflow: hidden; text-overflow: ellipsis; } .tb-rows small { font-weight: 400; color: #A9C7B4; }
.tf:not(.flat) .tb-rows span { color: #A9C7B4; } .tf:not(.flat) .tb-rows b { color: #EDFFF3; } .tf:not(.flat) .tb-rows b.up { color: #5cff98; } .tf:not(.flat) .tb-rows b.down { color: #ff6b78; }
.swipe .tb-body { gap: .3em; } .swipe .tb-v { font-size: 1.3em; }
/* mini trails under the dials (last ~14 stored values) and the extreme-fear streak chip; the line draws itself in */
.tb-spark { width: 78%; height: 1.05em; margin-top: .15em; overflow: visible; } .tb-spark polyline { fill: none; stroke: #8FA396; stroke-width: 1.6; vector-effect: non-scaling-stroke; stroke-dasharray: 1; stroke-dashoffset: 1; animation: tbdraw 1.4s .3s ease-out forwards; } .tb-spark circle { fill: #EDF5EF; }
.tb-spark.hot polyline { stroke: #E8858F; } .tf:not(.flat) .tb-spark polyline { stroke: #9dffc4; filter: drop-shadow(0 0 2px rgba(92,255,152,.5)); } .tf:not(.flat) .tb-spark.hot polyline { stroke: #ff6b78; filter: drop-shadow(0 0 2px rgba(255,107,120,.55)); }
@keyframes tbdraw { to { stroke-dashoffset: 0; } }
.tb-streak { margin-top: .2em; padding: .05em .55em; border-radius: 999px; font-size: .68em; font-weight: 600; white-space: nowrap; color: #E8858F; background: rgba(232,133,143,.12); border: 1px solid rgba(232,133,143,.35); } .tf:not(.flat) .tb-streak { color: #ffd0d5; box-shadow: 0 0 .5em rgba(255,107,120,.35); }
.swipe .tb-spark, .swipe .tb-streak { display: none; }
@media (prefers-reduced-motion: reduce) { .tw-baro, .tb-needle, .tb-g.extreme .tb-dial, .tb-spark polyline { animation: none; transition: none; stroke-dashoffset: 0; } }
.tf-tag { position: absolute; z-index: 3; display: flex; padding: 0; background: none; border: 0; font-size: 13px; font-weight: 600; white-space: nowrap; color: #EDF5EF; transform: translate(-50%, -100%); }
/* the ticker pill: rounded, monitor-wide; logo circle, ticker, sector chip, and how many strategies watch it */
.tf-stock { flex: 1; min-width: 0; display: flex; align-items: center; gap: .5em; height: 2.05em; padding: 0 .3em 0 .3em; border-radius: 999px; background: linear-gradient(180deg, rgba(10,30,18,.92), rgba(4,14,8,.92)); border: 1px solid rgba(62,214,122,.6); box-shadow: 0 0 0 1px rgba(62,214,122,.12), 0 0 16px rgba(31,166,78,.3); transition: box-shadow .4s, border-color .4s; }
.tf-stock b { font-size: 1.12em; font-weight: 800; letter-spacing: .01em; }
.tf-stock .lg { flex: none; width: 1.5em; height: 1.5em; border-radius: 999px; display: grid; place-items: center; font-style: normal; font-size: .9em; font-weight: 800; color: #04120A; background: linear-gradient(180deg, #8dffb8, #2fbf68); }
.tf-stock em { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-style: normal; font-size: .78em; font-weight: 600; padding: .1em .55em; border-radius: 999px; background: rgba(62,214,122,.14); color: #9fe9bd; }
.tf-stock .lg.rt { margin-left: auto; }
.tf.v9 .tf-wall { background: linear-gradient(180deg, rgba(6,20,12,.9), rgba(3,10,6,.9)); box-shadow: inset 0 0 2.4em rgba(62,214,122,.12); border-radius: 0; }
/* v11: the market wall as three lit panels on the curved LED wall (Portfolio, chart + volume profile, Sectors / Market / Crypto) */
.tf.r11 .tf-wall { background: none; box-shadow: none; gap: .7em; overflow: visible; }
.tf.r11 .tw-pf, .tf.r11 .tw-mid, .tf.r11 .tw-sec { background: linear-gradient(180deg, rgba(8,24,15,.78), rgba(4,13,8,.88)); border: 1px solid rgba(92,255,152,.22); border-radius: .55em; box-shadow: inset 0 0 2em rgba(31,166,78,.07); overflow: hidden; }
.tf.v9 .tf-tag { transform: translate(-50%, -50%); }
.tf-stock.v9 { justify-content: space-between; height: 1.7em; padding: 0 .18em; }
.tf-stock.v9 b { font-family: ui-monospace, 'DejaVu Sans Mono', Menlo, Consolas, monospace; letter-spacing: .08em; font-size: 1em; }
.tf-stock.v9 .lg.rt { margin-left: 0; }
.tf-stock .lg.zero { background: rgba(143,163,150,.22); color: #C9D6CD; }
.tf-tag .ct { flex: none; margin-left: auto; min-width: 1.6em; height: 1.5em; line-height: 1.5em; padding: 0 .45em; border-radius: 999px; text-align: center; background: rgba(31,166,78,.9); color: #04120A; font-weight: 800; }
.tf-stock.none { border-color: rgba(143,163,150,.28); box-shadow: none; color: #8FA396; } .tf-stock.none b { font-size: .95em; font-weight: 600; } .tf-stock.none .lg { background: rgba(143,163,150,.22); color: #C9D6CD; }
.tf-tag.error .tf-stock { border-color: rgba(232,133,143,.5); }
.tf-tag.hit .tf-stock, .tf-cell.hit { border-color: #8dffb8; box-shadow: 0 0 0 2px rgba(62,214,122,.5), 0 0 26px rgba(62,214,122,.55); }
@media (prefers-reduced-motion: reduce) { .tf-stock { transition: none; } }
/* desk leader crown (lib/live/leader.ts): gold, above the leading desk's pill; a soft glow breathes, a pop when it moves */
.tf-crown { position: absolute; left: 50%; top: 0; transform: translate(-50%, -88%); width: 1.9em; height: 1.3em; pointer-events: auto; filter: drop-shadow(0 0 .35em rgba(255,200,60,.75)); animation: crPop .6s ease-out, crGlow 3.2s ease-in-out .6s infinite; }
.tf-crown .cr { display: block; width: 100%; height: 100%; }
.tf-crown .cr path { fill: #F7C948; stroke: #FFE9A3; stroke-width: .9; stroke-linejoin: round; }
.tf-crown .cr circle { fill: #FFF1BF; }
.tf-crown.flat { position: static; transform: none; width: 18px; height: 12px; flex: none; animation: crGlow 3.2s ease-in-out infinite; }
@keyframes crPop { 0% { transform: translate(-50%, -40%) scale(.4); opacity: 0; } 70% { transform: translate(-50%, -95%) scale(1.15); opacity: 1; } 100% { transform: translate(-50%, -88%) scale(1); } }
@keyframes crGlow { 0%, 100% { opacity: .8; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .tf-crown, .tf-crown.flat { animation: none; } }
.tf-tag.deal .tf-stock { border-color: #9DFFC4; box-shadow: 0 0 0 3px rgba(157,255,196,.6), 0 0 34px rgba(92,255,152,.75); }
.tf-grid { position: absolute; left: 0; right: 0; bottom: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; align-content: start; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.flat .tw-big { font-size: 1.75em; }
/* tablet / phone (2D wall): the portfolio and sector columns get a floor width so no figure or sector name is cut off (Qucy, Dec 4) */
.flat .tf-wall { grid-template-columns: minmax(8.4em, 28%) 1fr minmax(7.6em, 26%); }
.flat .tf-wall > div { padding: .6em .6em; }
.flat .tw-srow { grid-template-columns: minmax(1.8em, 1fr) auto 1.5em; gap: .35em; }
.flat .tw-rows > div { gap: .3em; white-space: nowrap; }
.swipe .tf-wall { grid-template-columns: minmax(11.2em, 35%) minmax(0, 1fr) minmax(7.2em, 23%); }
.swipe .tw-ch { gap: .35em; font-size: .86em; } .swipe .tw-big { font-size: 1.55em; }
/* phone wall chart header: the middle column is ~110 px, so the title stays on one line (ellipsis) and the price / change wrap below it instead of being cut off at the right edge */
.swipe .tw-ch { flex-wrap: wrap; row-gap: 0; } .swipe .tw-ch b { font-size: 1.3em; max-width: 100%; overflow: hidden; text-overflow: ellipsis; } .swipe .tw-sub { display: none; } .swipe .tw-ch .tw-px { margin-left: 0; font-size: 1.1em; }
.tf-cell { text-align: left; padding: 8px 10px; border-radius: 12px; background: linear-gradient(180deg, rgba(18,42,27,.9), rgba(9,23,14,.9)); border: 1px solid rgba(62,214,122,.2); font-size: 13px; color: #EDF5EF; display: flex; flex-direction: column; gap: 2px; }
.tf-cell .ct { min-width: 22px; padding: 0 6px; border-radius: 999px; text-align: center; background: rgba(31,166,78,.9); color: #04120A; font-weight: 700; }
.tf-cell.idle .ct, .tf-cell.disabled .ct { background: rgba(143,163,150,.25); color: #C9D6CD; } .tf-cell.idle, .tf-cell.disabled { opacity: .75; }
.tf-cell .sym { font-weight: 700; font-size: 15px; }
.sp { width: 100%; height: 20px; } .sp path { fill: none; stroke: #3ED67A; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.tf-dd { position: absolute; z-index: 5; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, 92%); max-height: 80%; overflow: auto; padding: 16px 18px; border-radius: 16px; background: #0C1810; border: 1px solid rgba(62,214,122,.55); box-shadow: 0 0 0 1px rgba(62,214,122,.2), 0 24px 70px rgba(0,0,0,.6); }
.tf-dd ul { display: flex; flex-direction: column; gap: 4px; }
.tf-dd li { display: grid; grid-template-columns: 70px 1fr 110px 70px; align-items: center; gap: 10px; padding: 5px 6px; border-radius: 8px; cursor: pointer; } .tf-dd li:hover { background: rgba(255,255,255,.04); }
.muted { color: #8FA396; }
</style>
