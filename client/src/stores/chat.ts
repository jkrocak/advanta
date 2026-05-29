import { defineStore } from 'pinia'
import { ref } from 'vue'
import { chatApi } from '../api'
import type { Message } from '../types'

export const useChatStore = defineStore('chat', () => {
  const messages = ref<Message[]>([])
  const streamingContent = ref('')
  const isStreaming = ref(false)

  async function loadHistory(thesisId: string) {
    const { data } = await chatApi.history(thesisId)
    messages.value = data
  }

  function appendToken(token: string) {
    streamingContent.value += token
  }

  function finalizeStream(content: string) {
    messages.value.push({
      _id: Date.now().toString(),
      thesisId: '',
      role: 'assistant',
      content,
      metadata: {},
      createdAt: new Date().toISOString(),
    })
    streamingContent.value = ''
    isStreaming.value = false
  }

  function addUserMessage(thesisId: string, content: string) {
    messages.value.push({
      _id: Date.now().toString(),
      thesisId,
      role: 'user',
      content,
      metadata: {},
      createdAt: new Date().toISOString(),
    })
  }

  function clear() {
    messages.value = []
    streamingContent.value = ''
    isStreaming.value = false
  }

  return { messages, streamingContent, isStreaming, loadHistory, appendToken, finalizeStream, addUserMessage, clear }
})
