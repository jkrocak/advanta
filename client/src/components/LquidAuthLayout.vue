<template>
  <div class="lq-auth">
    <header class="lq-top">
      <RouterLink to="/login" class="lq-brand" aria-label="lquid">
        <LquidMark />
        <span>lquid</span>
      </RouterLink>
      <div class="lq-chip"><span class="dot"></span> Secure link</div>
    </header>
    <div class="lq-wrap">
      <div class="lq-card">
        <div class="lq-card-bg"></div>
        <div class="lq-halo"></div>
        <div class="lq-ring"></div>
        <div class="lq-card-inner">
          <slot />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import LquidMark from './LquidMark.vue'
import '../assets/lquid-auth.css'

onMounted(() => {
  document.title = 'lquid'
})
</script>
