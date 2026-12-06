<template>
  <div class="vsw" role="tablist" aria-label="View" data-testid="view-switch">
    <button role="tab" :aria-selected="vm.mode === 'stocks'" :class="{ on: vm.mode === 'stocks' }" @click.stop="pick('stocks')">Stocks</button>
    <button role="tab" :aria-selected="vm.mode === 'crypto'" :class="{ on: vm.mode === 'crypto' }" @click.stop="pick('crypto')">Crypto</button>
  </div>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import { homeFor, modeForPath, useViewModeStore, type ViewMode } from '../../stores/viewMode'

const vm = useViewModeStore()
const router = useRouter()
const route = useRoute()
function pick(m: ViewMode) {
  vm.set(m)
  // leave the other view's pages; the shared Journal stays where it is
  const own = modeForPath(route.path)
  if (own !== null && own !== m) router.push(homeFor(m))
}
</script>

<style scoped>
.vsw { display: inline-flex; padding: 2px; border-radius: 9999px; background: rgba(255,255,255,.05); box-shadow: inset 0 0 0 1px rgba(62,214,122,.22); }
.vsw button { padding: 3px 11px; border-radius: 9999px; font-size: 12px; font-weight: 600; color: #8FA396; line-height: 1.3; }
.vsw button:hover { color: #EDF5EF; }
.vsw button.on { background: rgba(62,214,122,.16); color: #3ED67A; box-shadow: inset 0 0 0 1px rgba(62,214,122,.45); }
@media (max-width: 480px) { .vsw button { padding: 3px 9px; font-size: 11px; } }
</style>
