<!--
  LQ-12: find any watched stock by ticker or company name. On a computer, typing anywhere on the main screen opens it
  (LiveView calls openWith with the first key); on a tablet or phone the search button opens it with the keyboard.
  Picking a stock emits `pick`; LiveView opens it in the main screen's stock view. Display only.
  The box stays mounted (hidden) so a button tap can focus the field straight away and phones show their keyboard.
-->
<template>
  <Teleport to="body">
    <div class="ss" :class="{ open }" :aria-hidden="!open" data-testid="stock-search" @click.self="close" @touchmove.self.prevent>
      <div class="ss-box rounded-2xl border border-lq-line bg-lq-bg text-lq-text" role="dialog" aria-label="Find a stock">
        <div class="ss-row">
          <svg class="ss-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5" /><path d="M12.3 12.3l4.2 4.2" /></svg>
          <input
            ref="inp"
            v-model="q"
            class="ss-inp"
            type="search"
            :tabindex="open ? 0 : -1"
            placeholder="Ticker or company name"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="go"
            role="combobox"
            aria-label="Find a stock by ticker or company name"
            aria-autocomplete="list"
            aria-controls="ss-list"
            :aria-expanded="open && hits.length > 0"
            :aria-activedescendant="hits.length ? `ss-opt-${sel}` : undefined"
            data-testid="stock-search-input"
            @input="sel = 0"
            @keydown.down.prevent="move(1)"
            @keydown.up.prevent="move(-1)"
            @keydown.enter.prevent="pick(hits[sel])"
            @keydown.esc.stop.prevent="close"
          />
          <button type="button" class="ss-x" title="Close" aria-label="Close the search" :tabindex="open ? 0 : -1" @click="close">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" /></svg>
          </button>
        </div>
        <ul v-if="hits.length" id="ss-list" ref="listEl" class="ss-list" role="listbox" aria-label="Matching stocks">
          <li
            v-for="(h, i) in hits"
            :id="`ss-opt-${i}`"
            :key="h.symbol"
            class="ss-opt"
            :class="{ on: i === sel }"
            role="option"
            :aria-selected="i === sel"
            data-testid="stock-search-option"
            @mousemove="sel = i"
            @mousedown.prevent
            @click="pick(h)"
          >
            <b class="ss-sym">{{ h.symbol }}</b>
            <span class="ss-name">{{ h.name }}</span>
            <i v-if="h.tag" class="ss-tag" :class="h.tag">{{ h.tag === 'trade' ? 'In trade' : 'Potential buy' }}</i>
            <span class="ss-px tabular-nums">{{ h.price != null ? h.price.toFixed(2) : '' }}</span>
            <span class="ss-day tabular-nums" :class="dayTone(h.day)">{{ h.day != null ? pct(h.day, 1, true) : '' }}</span>
          </li>
        </ul>
        <p v-else-if="q.trim()" class="ss-msg" data-testid="stock-search-none">{{ loading ? 'Loading stocks…' : `No stock lquid watches matches “${q.trim()}”` }}</p>
        <p v-else class="ss-msg">Type a ticker or a company name</p>
        <p class="ss-foot"><span>↑ ↓ to move · Enter to open · Esc to close</span><span>{{ stocks.length ? `${stocks.length} stocks watched` : '' }}</span></p>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { pct } from '../../format'
import { searchStocks, type SearchStock } from '../../lib/live/search'

const props = defineProps<{ stocks: SearchStock[]; loading?: boolean }>()
const emit = defineEmits<{ (e: 'pick', symbol: string): void; (e: 'open'): void }>()

const open = ref(false)
const q = ref('')
const sel = ref(0)
const inp = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const hits = computed(() => searchStocks(props.stocks, q.value, 8))
const dayTone = (v: number | null | undefined) => (v == null || Math.round(v * 1000) === 0 ? 'muted' : v > 0 ? 'up' : 'down')

/** Opens the search with `text` already typed (the key that started it), or empty from the button. */
function openWith(text = '') {
  q.value = text
  sel.value = 0
  if (!open.value) emit('open')
  open.value = true
  inp.value?.focus({ preventScroll: true }) // straight away, inside the key press or tap, so a phone shows its keyboard
}
function close() {
  if (!open.value) return
  open.value = false
  q.value = ''
  inp.value?.blur()
}
function move(d: number) {
  const n = hits.value.length
  if (!n) return
  sel.value = (sel.value + d + n) % n
  nextTick(() => listEl.value?.querySelector('.ss-opt.on')?.scrollIntoView?.({ block: 'nearest' }))
}
function pick(h: SearchStock | undefined) {
  if (!h) return
  emit('pick', h.symbol)
  close()
}

defineExpose({ openWith, close, isOpen: () => open.value })
</script>

<style scoped>
.ss { position: fixed; inset: 0; z-index: 95; display: flex; justify-content: center; align-items: flex-start; padding: max(10vh, 56px) 12px 12px; background: rgba(7, 17, 10, .55); opacity: 0; pointer-events: none; transition: opacity .14s ease; }
.ss.open { opacity: 1; pointer-events: auto; }
.ss-box { width: min(560px, 100%); max-height: calc(100% - 8px); display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 18px 50px rgba(0, 0, 0, .45), 0 0 0 1px rgba(62, 214, 122, .08); transform: translateY(-6px); transition: transform .14s ease; }
.ss.open .ss-box { transform: none; }
.ss-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-bottom: 1px solid #1C3324; }
.ss-ico { width: 18px; height: 18px; flex: none; color: #8FA396; }
.ss-inp { flex: 1; min-width: 0; background: transparent; border: 0; outline: none; color: #EDF5EF; font-size: 16px; /* 16 px: phones do not zoom into the field */ }
.ss-inp::placeholder { color: #8FA396; }
.ss-inp::-webkit-search-cancel-button { display: none; }
.ss-x { width: 28px; height: 28px; flex: none; display: grid; place-items: center; border-radius: 8px; color: #8FA396; }
.ss-x:hover { color: #EDF5EF; background: rgba(255, 255, 255, .05); }
.ss-x svg { width: 16px; height: 16px; }
.ss-list { overflow-y: auto; padding: 4px; margin: 0; list-style: none; }
.ss-opt { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto 64px 56px; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; cursor: pointer; font-size: 14px; }
.ss-opt.on { background: #101F15; box-shadow: inset 0 0 0 1px rgba(62, 214, 122, .55); }
.ss-sym { font-weight: 600; }
.ss-name { color: #8FA396; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ss-tag { font-style: normal; font-size: 11px; font-weight: 600; letter-spacing: .04em; padding: 1px 8px; border-radius: 999px; white-space: nowrap; }
.ss-tag.trade { color: #3ED67A; box-shadow: inset 0 0 0 1px rgba(62, 214, 122, .5); }
.ss-tag.buy { color: #8FD3FF; box-shadow: inset 0 0 0 1px rgba(143, 211, 255, .45); }
.ss-px, .ss-day { text-align: right; }
.ss-day.muted { color: #8FA396; }
.ss-day.up { color: #3ED67A; }
.ss-day.down { color: #FDA4AF; }
.ss-msg { padding: 16px 14px; margin: 0; color: #8FA396; font-size: 14px; }
.ss-foot { display: flex; justify-content: space-between; gap: 8px; padding: 6px 12px; margin: 0; border-top: 1px solid #1C3324; color: #8FA396; font-size: 11px; letter-spacing: .04em; }
@media (hover: none), (max-width: 520px) { .ss-foot span:first-child { display: none; } }
@media (max-width: 520px) {
  .ss { padding-top: 12px; }
  .ss-opt { grid-template-columns: 56px minmax(0, 1fr) auto 56px; gap: 8px; }
  .ss-day { display: none; }
  .ss-tag { font-size: 10px; padding: 1px 6px; }
}
@media (prefers-reduced-motion: reduce) { .ss, .ss-box { transition: none; } }
</style>
