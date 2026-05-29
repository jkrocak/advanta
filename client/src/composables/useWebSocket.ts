import { io, Socket } from 'socket.io-client'
import { useAuthStore } from '../stores/auth'

let marketSocket: Socket | null = null
let chatSocket: Socket | null = null

export function useMarketSocket() {
  if (!marketSocket) {
    const authStore = useAuthStore()
    marketSocket = io(`${import.meta.env.VITE_WS_URL}/market`, {
      auth: { token: authStore.accessToken },
      transports: ['websocket'],
    })
  }
  return marketSocket
}

export function useChatSocket() {
  if (!chatSocket) {
    const authStore = useAuthStore()
    chatSocket = io(`${import.meta.env.VITE_WS_URL}/chat`, {
      auth: { token: authStore.accessToken },
      transports: ['websocket'],
    })
  }
  return chatSocket
}

export function disconnectSockets() {
  marketSocket?.disconnect()
  chatSocket?.disconnect()
  marketSocket = null
  chatSocket = null
}
