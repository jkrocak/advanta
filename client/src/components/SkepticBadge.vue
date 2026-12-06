<template>
  <div v-if="sk" class="text-xs" data-testid="skeptic-badge">
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1" :class="cls" :title="'Skeptic ' + (sk.v || '')">
        <svg viewBox="0 0 16 16" class="h-3 w-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path v-if="sk.verdict === 'PASS'" d="M3.5 8.5l3 3 6-7" />
          <path v-else-if="sk.verdict === 'VETO'" d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
          <path v-else d="M3 8h10" />
        </svg>
        {{ label }}
      </span>
      <span class="muted">skeptic · {{ stageText }}</span>
      <span v-if="sk.enforced === false" class="rounded-md bg-white/5 px-1.5 py-0.5 muted" title="Shadow mode: logged and shown, but it changes nothing">shadow</span>
    </div>
    <ul class="mt-1.5 space-y-1 text-lq-soft">
      <li v-for="(r, i) in shown" :key="i" class="leading-snug">{{ r }}</li>
    </ul>
    <button v-if="(sk.reasons || []).length > 1" type="button" class="mt-1 text-lq-soft underline-offset-2 hover:underline" @click="open = !open">{{ open ? 'less' : `${sk.reasons.length - 1} more` }}</button>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
const props = defineProps<{ sk?: any }>()
const open = ref(false)
const cls = computed(() => (props.sk?.verdict === 'VETO' ? 'text-red-300 ring-red-400/40 bg-red-400/10' : props.sk?.verdict === 'REDUCE' ? 'text-amber-200 ring-amber-300/40 bg-amber-300/10' : 'text-lq-soft ring-lq-green/50 bg-lq-green/10'))
const label = computed(() => (props.sk?.verdict === 'REDUCE' ? `REDUCE ×${Number(props.sk.mult).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}` : props.sk?.verdict))
const stageText = computed(() => (props.sk?.preview ? 'preview as of now; the real check runs at the open' : props.sk?.stage === 'queue' ? 'checked when queued' : 'checked at the open'))
const shown = computed(() => ((props.sk?.reasons || []) as string[]).slice(0, open.value ? 99 : 1))
</script>
