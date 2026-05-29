import { ref } from 'vue'
import { v4 as uuid } from 'uuid'
import { useChatSocket } from './useWebSocket'
import { useChatStore } from '../stores/chat'
import { useOverlaysStore } from '../stores/overlays'
import { useScratchpadStore } from '../stores/scratchpad'

export function useThesisChat(thesisId: string) {
  const chatStore = useChatStore()
  const overlaysStore = useOverlaysStore()
  const scratchpadStore = useScratchpadStore()
  const sending = ref(false)
  const error = ref<string | null>(null)

  function send(content: string) {
    if (!content.trim() || sending.value) return
    const socket = useChatSocket()
    const streamId = uuid()

    sending.value = true
    error.value = null
    chatStore.isStreaming = true
    chatStore.streamingContent = ''
    chatStore.addUserMessage(thesisId, content)

    socket.emit('chat:send', { thesisId, content, streamId })

    socket.once(`chat:done`, async (data: any) => {
      if (data.streamId !== streamId) return
      chatStore.finalizeStream(data.fullContent)
      sending.value = false

      if (data.overlaysGenerated) {
        await overlaysStore.fetchByThesis(thesisId)
      }
    })

    socket.once('chat:error', (data: any) => {
      if (data.streamId !== streamId) return
      error.value = data.error
      chatStore.isStreaming = false
      sending.value = false
    })
  }

  return { sending, error, send }
}
