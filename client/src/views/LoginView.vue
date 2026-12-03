<template>
  <LquidAuthLayout>
    <h1>Sign in</h1>
    <p class="lq-lede">Restricted access. Authorized personnel only.</p>
    <form @submit.prevent="handleLogin" class="lq-form">
      <label class="lq-label">Email
        <input v-model="email" type="email" class="lq-input" autocomplete="username" required />
      </label>
      <label class="lq-label">Password
        <input v-model="password" type="password" class="lq-input" autocomplete="current-password" required />
      </label>
      <p v-if="error" class="lq-error">{{ error }}</p>
      <button type="submit" class="lq-btn" :disabled="loading">{{ loading ? 'Signing in…' : 'Sign in' }}</button>
    </form>
    <p class="lq-foot">
      No account? <RouterLink to="/register">Create one</RouterLink>
    </p>
  </LquidAuthLayout>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter, RouterLink } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import LquidAuthLayout from '../components/LquidAuthLayout.vue'

const router = useRouter()
const authStore = useAuthStore()
const email = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')

async function handleLogin() {
  loading.value = true; error.value = ''
  try { await authStore.login(email.value, password.value); router.push('/') }
  catch (e: any) { error.value = e.response?.data?.message || 'Login failed' }
  finally { loading.value = false }
}
</script>
