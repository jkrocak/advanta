<template>
  <section class="pg" :class="{ open }" :data-testid="'guide-' + id">
    <button type="button" class="pg-head" :aria-expanded="open" @click="toggle">
      <span class="pg-q" aria-hidden="true">?</span>
      <span class="pg-title">{{ g.title }}</span>
      <span class="pg-sum">{{ g.summary }}</span>
      <span v-if="!forceOpen" class="pg-act">{{ open ? 'Hide' : 'Show' }}</span>
    </button>
    <div v-if="open" class="pg-body">
      <p class="pg-psum">{{ g.summary }}</p>
      <slot name="art" />
      <ol class="pg-steps">
        <li v-for="(s, k) in g.steps" :key="k">
          <span class="pg-vis" aria-hidden="true">
            <svg v-if="s.vis?.kind === 'dot'" viewBox="0 0 40 20"><circle cx="20" cy="10" r="6" :fill="s.vis.color" /></svg>
            <svg v-else-if="s.vis?.kind === 'gauge'" viewBox="0 0 40 20"><defs><linearGradient :id="'pgg' + uid" x1="0" x2="1"><stop offset="0" stop-color="#fb7185" stop-opacity=".7" /><stop offset=".45" stop-color="#fb7185" stop-opacity=".15" /><stop offset=".45" stop-color="#3ed67a" stop-opacity=".15" /><stop offset="1" stop-color="#3ed67a" stop-opacity=".7" /></linearGradient></defs><rect x="2" y="8" width="36" height="5" rx="2.5" :fill="`url(#pgg${uid})`" /><rect x="17" y="5" width="1.6" height="11" fill="#EDF5EF" /><circle cx="27" cy="10.5" r="3.6" fill="#3ed67a" stroke="#07110a" stroke-width="1.2" /></svg>
            <svg v-else-if="s.vis?.kind === 'pips'" viewBox="0 0 40 20"><circle cx="5" cy="10" r="3" fill="#3ED67A" /><circle cx="13" cy="10" r="2.6" fill="none" stroke="#FDA4AF" stroke-width="1.3" /><circle cx="21" cy="10" r="3" fill="#3ED67A" /><circle cx="29" cy="10" r="2.6" fill="none" stroke="#FDA4AF" stroke-width="1.3" /><circle cx="36" cy="10" r="3.6" fill="#3ED67A" /></svg>
            <svg v-else-if="s.vis?.kind === 'tickets'" viewBox="0 0 40 20"><rect x="5" y="4" width="12" height="12" rx="2" fill="#9AA7B8" /><rect x="12" y="5" width="12" height="12" rx="2" fill="#C6A875" /><rect x="19" y="6" width="12" height="12" rx="2" fill="#7F9FB5" /></svg>
            <svg v-else-if="s.vis?.kind === 'race'" viewBox="0 0 40 20"><line x1="2" y1="13" x2="37" y2="13" stroke="#8FA396" stroke-width="1" /><line x1="37" y1="8" x2="37" y2="17" stroke="#EDF5EF" stroke-width="1.3" /><circle cx="29" cy="13" r="3" fill="#3ED67A" /><circle cx="22" cy="13" r="2.4" fill="#8FA396" /><circle cx="17" cy="13" r="2.4" fill="#8FD3FF" /></svg>
            <svg v-else-if="s.vis?.kind === 'tally'" viewBox="0 0 40 20"><path d="M3 10.5l2.5 2.5 4.5-5.5" stroke="#3ED67A" stroke-width="1.8" fill="none" stroke-linecap="round" /><path d="M15 13l6-6M17 7h4v4" stroke="#8FD3FF" stroke-width="1.6" fill="none" stroke-linecap="round" /><path d="M27 7l5 5M32 7l-5 5" stroke="#A78BFA" stroke-width="1.6" stroke-linecap="round" /><path d="M35 10h4" stroke="#94A3B8" stroke-width="1.6" /></svg>
            <svg v-else-if="s.vis?.kind === 'bell'" viewBox="0 0 40 20"><circle cx="20" cy="10" r="7" fill="none" stroke="#1C3324" stroke-width="2.2" /><path d="M20 3a7 7 0 0 1 6.6 9.3" fill="none" stroke="#3ED67A" stroke-width="2.2" stroke-linecap="round" /></svg>
            <svg v-else-if="s.vis?.kind === 'check'" viewBox="0 0 40 20"><rect x="3" y="7" width="34" height="6" rx="3" fill="#1C3324" /><rect x="3" y="7" width="22" height="6" rx="3" fill="#3ED67A" /></svg>
            <svg v-else-if="s.vis?.kind === 'profile'" viewBox="0 0 40 20"><rect x="22" y="1" width="8" height="3" fill="#8FA396" opacity=".6" /><rect x="14" y="5" width="16" height="3" fill="#8FA396" opacity=".6" /><rect x="4" y="9" width="26" height="3" fill="#3ED67A" /><rect x="12" y="13" width="18" height="3" fill="#8FA396" opacity=".6" /><rect x="24" y="17" width="6" height="2.5" fill="#8FA396" opacity=".6" /></svg>
            <span v-else-if="s.vis?.kind === 'key'" class="pg-key">{{ s.vis.text }}</span>
            <span v-else class="pg-n">{{ k + 1 }}</span>
          </span>
          <span>{{ s.text }}</span>
        </li>
      </ol>
      <dl v-if="g.terms?.length" class="pg-terms">
        <div v-for="t in g.terms" :key="t.term"><dt>{{ t.term }}</dt><dd>{{ t.means }}</dd></div>
      </dl>
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * "How to read this page": a short plain-words guide with drawn cues (lib/pageGuides.ts). Open on the first visit, then it
 * remembers whether you hid it (this browser only; a blocked storage just means it starts open).
 */
import { computed, ref } from 'vue'
import { guideOf, type PageId } from '../../lib/pageGuides'

const props = defineProps<{ id: PageId; forceOpen?: boolean }>()
const g = computed(() => guideOf(props.id))
const uid = Math.random().toString(36).slice(2, 8)
const KEY = `lq-guide-${props.id}`
const read = () => { try { return window.localStorage.getItem(KEY) } catch { return null } }
const open = ref(props.forceOpen || read() !== 'hidden')
function toggle() {
  if (props.forceOpen) return
  open.value = !open.value
  try { window.localStorage.setItem(KEY, open.value ? 'open' : 'hidden') } catch { /* storage blocked: fine */ }
}
</script>

<style scoped>
.pg { border: 1px solid #1C3324; border-radius: 14px; background: linear-gradient(180deg, rgba(31, 166, 78, .06), rgba(16, 31, 21, .55)); }
.pg-head { width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px 12px; text-align: left; border-radius: 14px; }
.pg-head:focus-visible { outline: 2px solid #1FA64E; outline-offset: 1px; }
.pg-q { flex: none; width: 20px; height: 20px; border-radius: 99px; background: rgba(62, 214, 122, .15); color: #3ED67A; font-weight: 800; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; }
.pg-title { flex: none; font-size: 13px; font-weight: 700; color: #EDF5EF; }
.pg-sum { min-width: 0; flex: 1; font-size: 12.5px; color: #8FA396; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pg.open .pg-sum { white-space: normal; }
.pg-act { flex: none; font-size: 11.5px; color: #3ED67A; font-weight: 600; }
.pg-body { padding: 2px 14px 12px; display: flex; flex-direction: column; gap: 10px; }
.pg-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px 22px; grid-template-columns: minmax(0, 1fr); font-size: 13px; color: #C9D6CD; }
@media (min-width: 900px) { .pg-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.pg-steps li { display: flex; gap: 10px; align-items: flex-start; }
.pg-vis { flex: none; width: 44px; height: 20px; display: inline-flex; align-items: center; justify-content: center; margin-top: 0; }
.pg-vis svg { width: 40px; height: 20px; }
.pg-key { font: 700 10px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 1px 5px; border-radius: 5px; border: 1px solid #2c4a36; color: #EDF5EF; white-space: nowrap; max-width: 44px; overflow: hidden; text-overflow: ellipsis; }
.pg-n { width: 18px; height: 18px; border-radius: 99px; background: #1C3324; color: #EDF5EF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
.pg-terms { margin: 0; display: grid; gap: 4px 18px; grid-template-columns: minmax(0, 1fr); font-size: 12px; border-top: 1px solid #1C3324; padding-top: 8px; }
@media (min-width: 900px) { .pg-terms { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.pg-terms div { display: flex; gap: 8px; }
.pg-terms dt { flex: none; font-weight: 700; color: #EDF5EF; min-width: 48px; }
.pg-terms dd { margin: 0; color: #8FA396; }
.pg-psum { display: none; margin: 0; font-size: 12.5px; color: #8FA396; }
@media (max-width: 640px) { .pg-sum { display: none; } .pg.open .pg-sum { display: none; } .pg-psum { display: block; } }
</style>
