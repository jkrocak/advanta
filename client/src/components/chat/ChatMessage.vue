<template>
  <div class="flex gap-3" :class="message.role === 'user' ? 'flex-row-reverse' : 'flex-row'">
    <div class="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-xs font-bold mt-0.5"
      :class="message.role === 'user' ? 'bg-primary text-white' : 'bg-surface-border text-slate-300'">
      {{ message.role === 'user' ? 'U' : 'AI' }}
    </div>

    <!-- User message: plain text -->
    <div v-if="message.role === 'user'"
      class="max-w-[80%] rounded-xl rounded-tr-sm px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap bg-primary text-white">
      {{ message.content }}
    </div>

    <!-- AI message: rendered markdown -->
    <div v-else
      class="max-w-[80%] rounded-xl rounded-tl-sm px-4 py-2.5 text-sm bg-surface text-slate-200
             prose prose-sm prose-invert prose-slate max-w-none
             prose-headings:text-slate-100 prose-headings:font-semibold
             prose-p:text-slate-200 prose-p:leading-relaxed
             prose-strong:text-white prose-strong:font-semibold
             prose-code:text-indigo-300 prose-code:bg-surface-card prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-xs prose-code:before:content-none prose-code:after:content-none
             prose-pre:bg-surface-card prose-pre:border prose-pre:border-surface-border prose-pre:text-slate-300
             prose-ul:text-slate-200 prose-ol:text-slate-200
             prose-li:marker:text-slate-400
             prose-blockquote:border-indigo-500 prose-blockquote:text-slate-400
             prose-hr:border-surface-border">
      <div v-html="renderedContent" />
      <div v-if="message.metadata?.overlaysGenerated" class="mt-1.5 text-xs opacity-60 not-prose">📍 Chart overlays added</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { marked } from 'marked'
import type { Message } from '../../types'

const props = defineProps<{ message: Message }>()

const renderedContent = computed(() => {
  if (props.message.role !== 'assistant') return ''
  return marked.parse(props.message.content ?? '', { breaks: true }) as string
})
</script>
