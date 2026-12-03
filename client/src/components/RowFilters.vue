<template>
  <div class="flex flex-wrap items-end gap-2 px-4 pb-3 text-sm">
    <label><span class="lbl">Stock</span><input :value="q('q')" placeholder="Ticker" class="inp !w-28" @input="put('q', val($event))" /></label>
    <label v-if="options?.length"><span class="lbl">{{ catLabel }}</span>
      <select :value="q('cat')" class="inp !w-36" @change="put('cat', val($event))"><option value="">All</option><option v-for="o in options" :key="o" :value="o">{{ o }}</option></select></label>
    <label v-if="dates"><span class="lbl">From</span><input type="date" :value="q('from')" class="inp !w-36" @input="put('from', val($event))" /></label>
    <label v-if="dates"><span class="lbl">To</span><input type="date" :value="q('to')" class="inp !w-36" @input="put('to', val($event))" /></label>
    <button v-if="active" class="pb-1.5 text-xs text-lq-muted underline" @click="clear">Clear</button>
    <span class="pb-1.5 text-xs muted">{{ shown }} of {{ total }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { mergeQuery, type RowFilter } from '../lib/table'

const props = defineProps<{ prefix: string; catLabel?: string; options?: string[]; dates?: boolean; shown: number; total: number }>()
const route = useRoute()
const router = useRouter()
const key = (n: string) => `${props.prefix}_${n}`
const q = (n: string) => String(Array.isArray(route.query[key(n)]) ? (route.query[key(n)] as string[])[0] : route.query[key(n)] ?? '')
const val = (e: Event) => (e.target as HTMLInputElement).value
const put = (n: string, v: string) => router.replace({ query: mergeQuery(route.query, { [key(n)]: v || undefined, [`${props.prefix}_page`]: undefined }) })
const active = computed(() => ['q', 'cat', 'from', 'to'].some((n) => q(n)))
const clear = () => router.replace({ query: mergeQuery(route.query, Object.fromEntries(['q', 'cat', 'from', 'to'].map((n) => [key(n), undefined]))) })
</script>
