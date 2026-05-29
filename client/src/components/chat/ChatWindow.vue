<template>
  <div class="flex flex-col h-full">
    <div ref="messagesEl" class="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
      <ChatMessage v-for="msg in chatStore.messages" :key="msg._id" :message="msg" />

      <!-- Streaming message -->
      <div v-if="chatStore.isStreaming" class="flex gap-3">
        <div class="w-7 h-7 rounded-full shrink-0 bg-surface-border flex items-center justify-center text-xs text-slate-300 mt-0.5">AI</div>
        <div class="max-w-[80%] bg-surface rounded-xl rounded-tl-sm px-4 py-2.5 text-sm text-slate-200
                    prose prose-sm prose-invert prose-slate max-w-none
                    prose-headings:text-slate-100 prose-p:text-slate-200 prose-p:leading-relaxed
                    prose-strong:text-white prose-code:text-indigo-300 prose-code:bg-surface-card prose-code:px-1 prose-code:rounded prose-code:before:content-none prose-code:after:content-none
                    prose-ul:text-slate-200 prose-ol:text-slate-200 prose-li:marker:text-slate-400">
          <div v-html="streamingHtml" /><span class="animate-pulse not-prose">▊</span>
        </div>
      </div>

      <div v-if="!chatStore.messages.length && !chatStore.isStreaming" class="text-center py-12 text-slate-500">
        <p class="text-4xl mb-3">🔬</p>
        <p class="font-medium">Start by describing your market thesis</p>
        <p class="text-sm mt-1">Claude will challenge your assumptions and help you think clearly</p>
      </div>
    </div>

    <div class="p-4 border-t border-surface-border">
      <div class="flex gap-2">
        <textarea
          v-model="input"
          @keydown.enter.exact.prevent="handleSend"
          rows="2"
          placeholder="Describe your thesis or ask a follow-up... (Enter to send)"
          class="input flex-1 resize-none text-sm"
          :disabled="sending"
        />
        <BaseButton @click="handleSend" :loading="sending" :disabled="!input.trim()" size="md" class="self-end">Send</BaseButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, computed } from 'vue'
import { marked } from 'marked'
import { useChatStore } from '../../stores/chat'
import { useThesisChat } from '../../composables/useThesisChat'
import ChatMessage from './ChatMessage.vue'
import BaseButton from '../ui/BaseButton.vue'

const props = defineProps<{ thesisId: string }>()
const chatStore = useChatStore()
const { sending, send } = useThesisChat(props.thesisId)

const streamingHtml = computed(() =>
  marked.parse(chatStore.streamingContent ?? '', { breaks: true }) as string
)
const input = ref('')
const messagesEl = ref<HTMLElement | null>(null)

function handleSend() {
  if (!input.value.trim()) return
  send(input.value)
  input.value = ''
}

watch(() => [chatStore.messages.length, chatStore.streamingContent], async () => {
  await nextTick()
  if (messagesEl.value) messagesEl.value.scrollTop = messagesEl.value.scrollHeight
})
</script>
