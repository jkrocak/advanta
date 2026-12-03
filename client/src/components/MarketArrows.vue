<template>
  <div class="card" data-testid="market-arrows">
    <div class="card-title flex flex-wrap items-center gap-2">
      <span>Market arrows (context, draft)</span>
      <span v-if="ctx?.alignment" class="pill normal-case tracking-normal" :class="verdictClass" data-testid="alignment">{{ ctx.alignment.verdict }} · {{ ctx.alignment.up }} up / {{ ctx.alignment.down }} down / {{ ctx.alignment.neutral }} neutral</span>
      <span class="ml-auto normal-case tracking-normal font-normal">as of {{ ctx?.date || '—' }} close</span>
    </div>
    <p v-if="!ctx" class="muted text-sm">Not available yet.</p>
    <ul v-else class="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
      <li v-for="a in ctx.arrows" :key="a.id" class="rounded-lg border border-lq-line p-3" :title="a.tip">
        <div class="flex items-center gap-2 text-sm font-semibold">
          <span class="text-xl leading-none" :class="cls(a.arrow)" :aria-label="a.arrow">{{ glyph(a.arrow) }}</span>{{ a.label }}
        </div>
        <div class="mt-1 text-xs muted">{{ a.value }}</div>
        <div class="text-[10px] muted opacity-70">{{ a.source }}</div>
      </li>
    </ul>
    <p class="mt-2 text-xs muted">Arrows pointing the same way = a steady breeze; mixed = swirling wind. Context only from stored end-of-day data: no strategy uses it, nothing here is advice. Economy and sentiment surveys are not included yet (see docs/LQUID-PHASE-MODEL-SPEC.md).</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ ctx: any }>()
const glyph = (a: string) => (a === 'up' ? '↗' : a === 'down' ? '↘' : a === 'neutral' ? '→' : '·')
const cls = (a: string) => (a === 'up' ? 'up' : a === 'down' ? 'down' : 'muted')
const verdictClass = computed(() => {
  const v = props.ctx?.alignment?.verdict || ''
  return v.includes('up') ? 'text-lq-soft bg-lq-green/15 ring-lq-green/40' : v.includes('down') ? 'text-rose-300 bg-rose-500/10 ring-rose-400/30' : 'text-amber-200 bg-amber-500/10 ring-amber-400/30'
})
</script>
