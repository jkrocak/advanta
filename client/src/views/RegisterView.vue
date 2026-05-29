<template>
  <div class="min-h-screen flex items-center justify-center p-4">
    <div class="card w-full max-w-sm">
      <h1 class="text-2xl font-bold text-white mb-1">Create Account</h1>
      <p class="text-slate-400 text-sm mb-6">Join Advanta — AI Thesis Validator</p>
      <form @submit.prevent="handleRegister" class="space-y-4">
        <input v-model="email" type="email" placeholder="Email" class="input w-full" required />
        <input v-model="username" type="text" placeholder="Username" class="input w-full" required />
        <input v-model="password" type="password" placeholder="Password (8+ chars)" class="input w-full" required />
        <p v-if="error" class="text-red-400 text-sm">{{ error }}</p>
        <BaseButton type="submit" :loading="loading" class="w-full">Create Account</BaseButton>
      </form>
      <p class="text-center text-sm text-slate-400 mt-4">
        Have an account? <RouterLink to="/login" class="text-primary hover:underline">Sign in</RouterLink>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import BaseButton from '../components/ui/BaseButton.vue'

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
