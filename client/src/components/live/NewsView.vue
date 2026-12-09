<!--
  Larger news view (Dec 9, Jeremy t2916u): opened from the news button on the main-screen detail; centred, closable
  (✕, Esc, click outside). Headlines from the app's own news feed for the stock, then market headlines. Display only.
-->
<template>
  <div class="nv" data-testid="news-view" @click.self="$emit('close')">
    <div class="nv-in" @click.stop>
      <header class="nv-head">
        <svg class="nv-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M6 8h5M6 11h8M6 13.5h6M13 8h1.5" /></svg>
        <b>News · {{ symbol }}</b><span v-if="name" class="nv-name">{{ name }}</span>
        <button type="button" class="nv-x" title="Close news" aria-label="Close news" data-testid="news-view-close" @click="$emit('close')">✕</button>
      </header>
      <ul class="nv-list">
        <li v-for="(h, k) in rows" :key="k">
          <div class="nv-meta">
            <svg v-if="h.label !== 'neutral'" viewBox="0 0 12 12" class="nv-dir" :class="h.label" aria-hidden="true"><path :d="h.label === 'bullish' ? 'M6 2l4 6H2z' : 'M6 10L2 4h8z'" /></svg>
            <span class="nv-sym" :class="{ mkt: h.market }">{{ h.market ? 'Market' : h.symbol }}</span>
            <span>{{ h.source }}</span><span v-if="h.when">·</span><span>{{ h.when }}</span>
            <span class="nv-score tabular-nums">{{ h.label === 'neutral' ? 'neutral' : (h.score > 0 ? '+' : '') + h.score.toFixed(2) }}</span>
          </div>
          <p>{{ h.headline }}</p>
        </li>
        <li v-if="!rows.length" class="nv-empty">No headlines in the last 3 days.</li>
      </ul>
      <p class="nv-foot">News direction comes from the record-only headline scorer. Nothing here trades.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
export interface NewsRow { symbol: string; headline: string; source: string; when: string; label: string; score: number; market?: boolean }
defineProps<{ symbol: string; name?: string; rows: NewsRow[] }>()
defineEmits<{ (e: 'close'): void }>()
</script>

<style scoped>
.nv { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(2,6,4,.55); animation: nvin .25s ease-out both; }
@keyframes nvin { from { opacity: 0; } }
.nv-in { width: min(760px, 92vw); max-height: min(78vh, 760px); display: flex; flex-direction: column; border-radius: 18px; border: 1px solid rgba(62,214,122,.38); background: linear-gradient(180deg, rgba(9,26,16,.98), rgba(4,12,8,.98)); box-shadow: 0 24px 70px rgba(0,0,0,.55), inset 0 1px 0 rgba(190,255,215,.08); color: #EDF5EF; overflow: hidden; }
.nv-head { display: flex; align-items: center; gap: 10px; padding: 16px 20px 12px; border-bottom: 1px solid rgba(62,214,122,.18); }
.nv-head b { font-size: 19px; } .nv-name { color: #A9C7B4; font-size: 14px; }
.nv-ico { width: 20px; height: 20px; color: #9dffc4; }
.nv-x { margin-left: auto; width: 34px; height: 34px; border-radius: 9px; border: 1px solid rgba(62,214,122,.35); background: rgba(5,15,9,.8); color: #CFE3D5; font-size: 15px; cursor: pointer; }
.nv-x:hover { border-color: rgba(141,255,184,.8); }
.nv-list { list-style: none; margin: 0; padding: 6px 20px; overflow-y: auto; }
.nv-list li { padding: 11px 0; border-bottom: 1px solid rgba(62,214,122,.12); }
.nv-list li:last-child { border-bottom: 0; }
.nv-list p { margin: 4px 0 0; font-size: 16px; line-height: 1.35; }
.nv-meta { display: flex; align-items: center; gap: 7px; font-size: 12px; color: #8FA396; }
.nv-sym { font-weight: 700; color: #9dffc4; } .nv-sym.mkt { color: #B7CCBE; }
.nv-score { margin-left: auto; }
.nv-dir { width: 10px; height: 10px; } .nv-dir.bullish { fill: #3ED67A; } .nv-dir.bearish { fill: #E8A0A8; }
.nv-empty { color: #8FA396; }
.nv-foot { margin: 0; padding: 10px 20px 14px; font-size: 11px; color: #7F9587; border-top: 1px solid rgba(62,214,122,.12); }
</style>
