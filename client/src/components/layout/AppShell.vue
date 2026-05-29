<template>
  <div class="flex h-screen">
    <SideNav />
    <div class="flex-1 flex flex-col overflow-hidden">
      <TopNav />
      <main class="flex-1 overflow-auto p-6">
        <RouterView />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import SideNav from './SideNav.vue'
import TopNav from './TopNav.vue'
</script>
