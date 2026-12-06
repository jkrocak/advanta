<template>
  <div>
    <div class="overflow-x-auto">
      <table class="tbl">
        <thead>
          <tr>
            <th v-for="c in cols" :key="c.key" :title="c.tip" :class="[c.align === 'right' ? 'text-right' : '', c.sticky ? 'sticky left-0 z-10 bg-lq-card pl-4' : '', c.sortable === false ? '' : 'cursor-pointer select-none hover:text-lq-text', c.cls]" :aria-sort="sortKey === c.key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'" @click="c.sortable === false || setSort(c.key)">
              <span class="whitespace-nowrap">{{ c.label }}<span v-if="sortKey === c.key" class="ml-1 text-lq-hi">{{ dir === 'asc' ? '▲' : '▼' }}</span><span v-else-if="c.sortable !== false" class="ml-1 opacity-20">↕</span></span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading"><td :colspan="cols.length" class="p-5 muted">Loading…</td></tr>
          <tr v-else-if="error"><td :colspan="cols.length" class="p-5 text-amber-200">{{ error }}</td></tr>
          <tr v-else-if="!rows.length"><td :colspan="cols.length" class="p-5 muted">{{ emptyText || 'Nothing to show.' }}</td></tr>
          <template v-else>
            <tr v-for="r in pageRows" :key="rowKey ? rowKey(r) : undefined" :class="clickable ? 'cursor-pointer hover:bg-white/5' : ''" @click="clickable && $emit('row', r)">
              <td v-for="c in cols" :key="c.key" :class="[c.align === 'right' ? 'text-right' : '', c.sticky ? 'sticky left-0 z-10 bg-lq-card pl-4 font-semibold' : '', c.cls]">
                <slot name="cell" :col="c" :row="r" :value="c.get(r)">{{ c.fmt ? c.fmt(c.get(r), r) : (c.get(r) ?? '—') }}</slot>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <div v-if="!loading && !error && rows.length && (rows.length > 10 || csvName)" class="flex flex-wrap items-center gap-3 border-t border-lq-line/60 px-4 py-2 text-xs muted">
      <span>{{ from }}–{{ to }} of {{ rows.length }}</span>
      <button class="btn-ghost !px-2 !py-0.5" :disabled="curPage <= 1" @click="setPage(curPage - 1)">‹ Prev</button>
      <span>Page {{ curPage }} / {{ pages }}</span>
      <button class="btn-ghost !px-2 !py-0.5" :disabled="curPage >= pages" @click="setPage(curPage + 1)">Next ›</button>
      <label class="ml-2">Rows <select :value="size" class="rounded border border-lq-line bg-lq-deep px-1 py-0.5" @change="setSize(($event.target as HTMLSelectElement).value)"><option v-for="n in [25, 50, 100, 250]" :key="n" :value="n">{{ n }}</option></select></label>
      <button v-if="csvName" class="btn-ghost ml-auto !px-2 !py-0.5" @click="exportCsv">Export CSV ({{ rows.length }})</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { clampInt, clampPage, mergeQuery, pageCount, paginate, sortRows, toCsv, type Col, type Dir } from '../lib/table'

const props = withDefaults(
  defineProps<{
    cols: Col[]
    rows: any[] // already filtered; sorted + paged here
    prefix?: string // URL key prefix, so several tables can live on one page
    defaultSort?: { key: string; dir: Dir } | null
    defaultSize?: number
    csvName?: string
    loading?: boolean
    error?: string
    emptyText?: string
    rowKey?: (r: any) => string
    clickable?: boolean
  }>(),
  { prefix: '', defaultSort: null, defaultSize: 50 },
)
defineEmits<{ row: [r: any] }>()
const route = useRoute()
const router = useRouter()
const k = (n: string) => props.prefix + n
const q = (n: string) => (Array.isArray(route.query[k(n)]) ? (route.query[k(n)] as string[])[0] : (route.query[k(n)] as string | undefined))
const push = (c: Record<string, string | undefined>) => router.replace({ query: mergeQuery(route.query, Object.fromEntries(Object.entries(c).map(([a, b]) => [k(a), b]))) })

const sortKey = computed(() => (q('sort') && props.cols.some((c) => c.key === q('sort')) ? q('sort')! : props.defaultSort?.key))
const dir = computed<Dir>(() => (q('dir') === 'asc' || q('dir') === 'desc' ? (q('dir') as Dir) : q('sort') ? 'desc' : props.defaultSort?.dir || 'desc'))
const size = computed(() => clampInt(q('ps'), 10, 250, props.defaultSize))
const sorted = computed(() => (sortKey.value ? sortRows(props.rows, props.cols.find((c) => c.key === sortKey.value), dir.value) : props.rows))
const curPage = computed(() => clampPage(clampInt(q('page'), 1, 1e6, 1), sorted.value.length, size.value))
const pages = computed(() => pageCount(sorted.value.length, size.value))
const pageRows = computed(() => paginate(sorted.value, curPage.value, size.value))
const from = computed(() => (sorted.value.length ? (curPage.value - 1) * size.value + 1 : 0))
const to = computed(() => Math.min(sorted.value.length, curPage.value * size.value))

function setSort(key: string) {
  const col = props.cols.find((c) => c.key === key)
  const sample = col ? props.rows.map((r) => col.get(r)).find((v) => v != null && v !== '') : undefined
  // same column: toggle; new column: text ascending, numbers descending
  const next: Dir = sortKey.value === key ? (dir.value === 'desc' ? 'asc' : 'desc') : typeof sample === 'string' ? 'asc' : 'desc'
  push({ sort: key, dir: next, page: undefined })
}
const setPage = (p: number) => push({ page: p > 1 ? String(p) : undefined })
const setSize = (v: string) => push({ ps: v === String(props.defaultSize) ? undefined : v, page: undefined })

defineExpose({ sorted }) // parent reads the filtered + sorted order (Stocks: prev / next on the detail page)

function exportCsv() {
  const blob = new Blob([toCsv(props.cols, sorted.value)], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${props.csvName}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
</script>
