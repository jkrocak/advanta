<template>
  <LquidAuthLayout>
    <h1>Create account</h1>
    <p class="lq-lede">Restricted access. Authorized personnel only.</p>
    <form @submit.prevent="handleRegister" class="lq-form">
      <label class="lq-label">Email
        <input v-model="email" type="email" class="lq-input" autocomplete="email" required />
      </label>
      <label class="lq-label">Username
        <input v-model="username" type="text" class="lq-input" autocomplete="username" required />
      </label>
      <label class="lq-label">Password
        <input v-model="password" type="password" class="lq-input" autocomplete="new-password" placeholder="8+ characters" required />
      </label>
      <p v-if="error" class="lq-error">{{ error }}</p>
      <button type="submit" class="lq-btn" :disabled="loading">{{ loading ? 'Creating…' : 'Create account' }}</button>
    </form>
    <p class="lq-foot">
      Have an account? <RouterLink to="/login">Sign in</RouterLink>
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
const username = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')

async function handleRegister() {
  loading.value = true; error.value = ''
  try { await authStore.register(email.value, username.value, password.value); router.push('/') }
  catch (e: any) { error.value = e.response?.data?.message || 'Registration failed' }
  finally { loading.value = false }
}
</script>
