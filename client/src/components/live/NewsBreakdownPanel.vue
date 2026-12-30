<!--
  LQ-16: the AI read of today's news (docs/NEWS-BREAKDOWN.md). Opened from the ribbon's "AI read" button or one of its
  lines; centred, closable (✕, Esc, tap outside). Each theme: what happened (from the stories), the likely chain of
  effects, who is likely to move and which way with how sure the AI is, our stocks first, and the stories behind it as
  links. Earlier reads stay open to pick. Display only: nothing here trades.
-->
<template>
  <div class="bd" data-testid="breakdown-panel" @click.self="$emit('close')">
    <div ref="box" class="bd-in" role="dialog" aria-modal="true" aria-label="AI read of the news" @click.stop>
      <header class="bd-head">
        <svg class="bd-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M6 8h5M6 11h8M6 13.5h6M13 8h1.5" /></svg>
        <div class="bd-ttl">
          <b>AI read of the news</b>
          <span v-if="b" class="bd-when">{{ slotName(b.slot) }} · {{ stamp(b.at) }} · from {{ b.stories }} stories</span>
        </div>
        <label v-if="okRuns.length > 1" class="bd-pick">
          <span class="sr">Earlier reads</span>
          <select :value="b?.id ?? ''" data-testid="breakdown-runs" @change="$emit('pick', ($event.target as HTMLSelectElement).value)">
            <option v-for="r in okRuns" :key="r.id" :value="r.id">{{ slotName(r.slot) }} · {{ stamp(r.at) }}</option>
          </select>
        </label>
        <button ref="closeBtn" type="button" class="bd-x" title="Close" aria-label="Close" data-testid="breakdown-close" @click="$emit('close')">✕</button>
      </header>

      <div class="bd-body">
        <p v-if="loading && !view" class="bd-empty">Loading the AI read…</p>
        <div v-else-if="view && !view.configured && !b" class="bd-empty">
          <b>The AI read is not set up yet.</b>
          <p>It needs the AI connection's key on the server. Once it is added, a read is written before the open and three times during the session.</p>
        </div>
        <div v-else-if="view && !b" class="bd-empty">
          <b>No read yet.</b>
          <p>The first one is written {{ nextSlot }}.</p>
          <button v-if="view.configured && !view.running" type="button" class="bd-btn" :disabled="running" @click="$emit('run')">{{ running ? 'Writing…' : 'Write one now' }}</button>
        </div>
        <template v-else-if="b">
          <p v-if="b.summary" class="bd-sum">{{ b.summary }}</p>
          <article v-for="t in b.themes" :key="t.id" :ref="(el) => (themeEls[t.id] = el as HTMLElement)" class="bd-th" :class="{ focus: t.id === focus }" :data-theme="t.id">
            <div class="bd-tags">
              <b v-for="o in t.ours" :key="o.symbol" class="bd-flag" :class="o.flag"><span>{{ o.flag === 'held' ? 'In trade' : 'Watching' }}</span> {{ o.symbol }}<i v-if="o.direction" :class="o.direction" :aria-label="o.direction === 'up' ? 'likely up' : 'likely down'">{{ o.direction === 'up' ? '▲' : '▼' }}</i></b>
              <span v-if="t.top" class="bd-conf" :class="t.top">{{ CONF_LABEL[t.top] }}</span>
            </div>
            <h3>{{ t.title }}</h3>
            <div class="bd-lbl">What happened</div>
            <p class="bd-what">{{ t.what }}<span v-if="t.whatFromHeadline" class="bd-note"> (the headline itself)</span></p>
            <template v-if="t.chain.length">
              <div class="bd-lbl">Likely chain of effects <span class="bd-note">the AI's expectation, not a fact</span></div>
              <ol class="bd-chain"><li v-for="(c, k) in t.chain" :key="k">{{ c }}</li></ol>
            </template>
            <template v-if="t.effects.length">
              <div class="bd-lbl">Likely to move</div>
              <ul class="bd-eff">
                <li v-for="(e, k) in t.effects" :key="k" :class="{ ours: !!e.symbol && ours(t, e.symbol) }">
                  <span class="bd-dir" :class="e.direction" :aria-label="e.direction === 'up' ? 'likely up' : 'likely down'">{{ e.direction === 'up' ? '▲' : '▼' }}</span>
                  <span class="bd-en"><b>{{ e.name }}</b><span v-if="e.symbol && e.symbol !== e.name" class="bd-sym">{{ e.symbol }}</span><span class="bd-kind">{{ e.kind }}</span></span>
                  <span class="bd-conf" :class="e.confidence">{{ e.confidence }}</span>
                  <span v-if="e.why" class="bd-why">{{ e.why }} <span class="bd-cite">{{ cites(t, e.stories) }}</span></span>
                </li>
              </ul>
            </template>
            <div class="bd-lbl">The stories behind it</div>
            <ul class="bd-src">
              <li v-for="(s, k) in t.sources" :key="s.id">
                <span class="bd-n">{{ k + 1 }}</span>
                <a v-if="s.url" :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.headline }}</a><span v-else>{{ s.headline }}</span>
                <small>{{ s.source }}<template v-if="s.also.length"> +{{ s.also.length }}</template> · {{ stamp(s.publishedAt) }}</small>
              </li>
            </ul>
          </article>
          <p v-if="!b.themes.length" class="bd-empty">This read found no theme likely to move markets.</p>
        </template>
      </div>
      <p class="bd-foot">Written by AI from the stories linked under each theme; it adds no facts of its own, and the chain of effects is its expectation. Information only, not advice. Nothing here trades.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CONF_LABEL, SLOT_LABEL, type BdTheme, type BdView } from '../../lib/floor/newsBreakdown'

const props = defineProps<{ view: BdView | null; focus?: string | null; loading?: boolean; running?: boolean }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'pick', id: string): void; (e: 'run'): void }>()
const b = computed(() => props.view?.breakdown ?? null)
const okRuns = computed(() => (props.view?.runs ?? []).filter((r) => r.status === 'ok'))
const themeEls: Record<string, HTMLElement> = {}
const box = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)

const slotName = (s: string) => SLOT_LABEL[s] ?? s
const stamp = (at: string) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
/** the story numbers an effect rests on, as numbered under the theme: "(1, 3)" */
function cites(t: BdTheme, ids: string[]) {
  const n = ids.map((id) => t.sources.findIndex((s) => s.id === id) + 1).filter((k) => k > 0)
  return n.length ? `(${n.join(', ')})` : ''
}
const ours = (t: BdTheme, sym: string) => t.ours.some((o) => o.symbol === sym)
const nextSlot = computed(() => {
  const s = props.view?.slots ?? []
  return s.length ? `at ${s.map((x) => x.et).join(', ')} ET on market days` : 'on the next market day'
})

function toFocus() {
  const el = props.focus ? themeEls[props.focus] : null
  if (el) el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
watch(() => [props.focus, b.value?.id], () => nextTick(toFocus))
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); emit('close') } }
onMounted(() => { window.addEventListener('keydown', onKey, true); closeBtn.value?.focus({ preventScroll: true }); nextTick(toFocus) })
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<style scoped>
.bd { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(2, 6, 4, .6); animation: bdin .25s ease-out both; }
@keyframes bdin { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .bd { animation: none; } }
.bd-in { width: min(860px, 94vw); max-height: min(86vh, 900px); display: flex; flex-direction: column; border-radius: 18px; border: 1px solid rgba(62, 214, 122, .38); background: linear-gradient(180deg, rgba(9, 26, 16, .98), rgba(4, 12, 8, .98)); box-shadow: 0 24px 70px rgba(0, 0, 0, .55), inset 0 1px 0 rgba(190, 255, 215, .08); color: #EDF5EF; overflow: hidden; }
.bd-head { display: flex; align-items: center; gap: 12px; padding: 14px 18px 12px; border-bottom: 1px solid rgba(62, 214, 122, .18); }
.bd-ico { width: 20px; height: 20px; color: #9DFFC4; flex: none; }
.bd-ttl { display: flex; flex-direction: column; min-width: 0; }
.bd-ttl b { font-size: 18px; font-weight: 600; }
.bd-when { font-size: 12px; color: #8FA396; }
.bd-pick { margin-left: auto; }
.bd-pick select { min-height: 44px; max-width: 220px; padding: 0 10px; border-radius: 10px; border: 1px solid #1C3324; background: #07110A; color: #C9D6CD; font-size: 14px; }
.bd-pick select:focus-visible { outline: none; border-color: #1FA64E; }
.bd-x { margin-left: 4px; width: 44px; height: 44px; flex: none; border-radius: 10px; border: 1px solid rgba(62, 214, 122, .35); background: rgba(5, 15, 9, .8); color: #CFE3D5; font-size: 15px; cursor: pointer; }
.bd-head .bd-x:first-of-type { margin-left: auto; }
.bd-pick + .bd-x { margin-left: 4px; }
.bd-x:hover, .bd-x:focus-visible { border-color: #3ED67A; outline: none; }
.bd-body { overflow-y: auto; padding: 6px 18px 12px; }
.bd-sum { margin: 10px 0 4px; font-size: 16px; line-height: 1.45; color: #C9D6CD; }
.bd-th { padding: 14px 0 16px; border-top: 1px solid rgba(62, 214, 122, .12); scroll-margin-top: 8px; }
.bd-th:first-of-type { border-top: 0; }
.bd-th.focus { margin: 0 -12px; padding-left: 12px; padding-right: 12px; border-radius: 12px; background: rgba(62, 214, 122, .06); }
.bd-th h3 { margin: 6px 0 8px; font-size: 18px; font-weight: 600; line-height: 1.3; }
.bd-tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.bd-flag { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 99px; }
.bd-flag span { text-transform: uppercase; letter-spacing: .08em; font-size: 11px; }
.bd-flag.held { color: #3ED67A; background: rgba(62, 214, 122, .16); }
.bd-flag.watch { color: #C9D6CD; background: rgba(143, 163, 150, .18); }
.bd-flag i { font-style: normal; } .bd-flag i.up { color: #3ED67A; } .bd-flag i.down { color: #FDA4AF; }
.bd-conf { font-size: 12px; color: #8FA396; padding: 2px 8px; border-radius: 99px; border: 1px solid #1C3324; white-space: nowrap; }
.bd-conf.high { color: #EDF5EF; border-color: rgba(62, 214, 122, .45); }
.bd-lbl { margin: 10px 0 4px; font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #8FA396; }
.bd-note { text-transform: none; letter-spacing: 0; font-weight: 400; color: #7F9587; }
.bd-what { margin: 0; font-size: 15px; line-height: 1.45; }
.bd-chain { margin: 0; padding-left: 20px; list-style: decimal; font-size: 14px; line-height: 1.45; color: #C9D6CD; }
.bd-chain li + li { margin-top: 2px; }
.bd-eff { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.bd-eff li { display: grid; grid-template-columns: 18px 1fr auto; gap: 2px 8px; align-items: baseline; padding: 6px 10px; border-radius: 10px; background: rgba(16, 31, 21, .6); }
.bd-eff li.ours { background: rgba(62, 214, 122, .08); }
.bd-dir { font-size: 13px; } .bd-dir.up { color: #3ED67A; } .bd-dir.down { color: #FDA4AF; }
.bd-en { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; font-size: 15px; }
.bd-sym { font-weight: 700; color: #9DFFC4; font-size: 13px; }
.bd-kind { font-size: 12px; color: #8FA396; }
.bd-why { grid-column: 2 / -1; font-size: 14px; line-height: 1.4; color: #C9D6CD; }
.bd-cite { color: #8FA396; font-size: 12px; }
.bd-src { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.bd-src li { display: grid; grid-template-columns: 18px 1fr; gap: 0 8px; font-size: 14px; line-height: 1.4; }
.bd-src small { grid-column: 2; font-size: 12px; color: #8FA396; }
.bd-n { color: #8FA396; font-size: 12px; text-align: right; padding-top: 2px; }
.bd-src a { color: #EDF5EF; text-decoration: underline; text-decoration-color: rgba(62, 214, 122, .45); text-underline-offset: 3px; }
.bd-src a:hover, .bd-src a:focus-visible { text-decoration-color: #3ED67A; outline: none; }
.bd-empty { padding: 26px 4px; color: #C9D6CD; font-size: 15px; line-height: 1.45; }
.bd-empty p { margin: 6px 0 0; color: #8FA396; font-size: 14px; }
.bd-btn { margin-top: 14px; min-height: 44px; padding: 0 18px; border-radius: 10px; border: 0; background: #168A3C; color: #EDF5EF; font-size: 14px; font-weight: 600; cursor: pointer; }
.bd-btn:hover, .bd-btn:focus-visible { background: #1FA64E; outline: none; }
.bd-btn:disabled { opacity: .6; cursor: default; }
.bd-foot { margin: 0; padding: 10px 18px 14px; font-size: 12px; color: #7F9587; border-top: 1px solid rgba(62, 214, 122, .12); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 640px) {
  .bd-in { width: 100vw; max-height: 100vh; height: 100vh; border-radius: 0; border: 0; }
  .bd-head { flex-wrap: wrap; padding: 10px 12px; }
  .bd-pick { order: 3; width: 100%; margin-left: 0; } .bd-pick select { width: 100%; max-width: none; }
  .bd-body { padding: 4px 12px 10px; }
}
</style>
