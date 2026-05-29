<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold text-white">Theses</h1>
      <RouterLink to="/theses/new"><BaseButton size="sm">+ New</BaseButton></RouterLink>
    </div>
    <div class="flex gap-2 flex-wrap">
      <button v-for="s in states" :key="s"
        @click="activeFilter = s"
        class="px-3 py-1 text-xs rounded-full transition-colors"
        :class="activeFilter === s ? 'bg-primary text-white' : 'bg-surface-card text-slate-400 hover:text-white'">
        {{ s || 'All' }}
      </button>
    </div>
    <div v-if="thesisStore.loading" class="text-slate-400 text-sm">Loading...</div>
    <div v-else class="space-y-3">
      <ThesisCard v-for="t in thesisStore.theses" :key="t._id" :thesis="t" />
      <p v-if="!thesisStore.theses.length" class="text-slate-500 text-sm text-center py-12">No theses found.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useThesisStore } from '../stores/thesis'
import ThesisCard from '../components/thesis/ThesisCard.vue'
import BaseButton from '../components/ui/BaseButton.vue'

const thesisStore = useThesisStore()
const states = ['', 'FORMING', 'ACTIVE', 'WATCHING_ENTRY', 'IN_POSITION', 'WATCHING_EXIT', 'INVALIDATED', 'COMPLETED']
const activeFilter = ref('')

watch(activeFilter, (s) => thesisStore.fetchAll(s || undefined))
onMounted(() => thesisStore.fetchAll())
</script>
