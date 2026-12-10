<script setup lang="ts">
import type { ModelId } from '@/engine/types'

withDefaults(
  defineProps<{
    modelId: ModelId
    size?: number
  }>(),
  { size: 14 },
)
</script>

<template>
  <svg v-if="modelId === 'dalton'" viewBox="0 0 16 16" :width="size" :height="size" aria-hidden="true">
    <circle cx="8" cy="8" r="5.3" fill="currentColor" />
  </svg>
  <svg v-else-if="modelId === 'thomson'" viewBox="0 0 16 16" :width="size" :height="size" aria-hidden="true">
    <circle
      cx="8"
      cy="8"
      r="5.8"
      fill="currentColor"
      fill-opacity="0.18"
      stroke="currentColor"
      stroke-width="1.2"
      stroke-dasharray="2.2 1.6"
    />
    <circle cx="8" cy="8" r="1.2" fill="currentColor" />
    <circle cx="5.2" cy="6.6" r="1" fill="currentColor" />
    <circle cx="10.8" cy="6.6" r="1" fill="currentColor" />
    <circle cx="8" cy="11.1" r="1" fill="currentColor" />
  </svg>
  <svg v-else-if="modelId === 'rutherford'" viewBox="0 0 16 16" :width="size" :height="size" aria-hidden="true">
    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1" stroke-opacity="0.55" />
    <circle cx="8" cy="8" r="1.75" fill="currentColor" />
  </svg>
  <svg v-else-if="modelId === 'bohr'" viewBox="0 0 16 16" :width="size" :height="size" aria-hidden="true">
    <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1" stroke-opacity="0.5" />
    <circle cx="8" cy="8" r="3.9" fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity="0.82" />
    <circle cx="8" cy="8" r="1.35" fill="currentColor" />
    <circle cx="11.9" cy="8" r="1.15" fill="currentColor" />
  </svg>
  <svg v-else viewBox="0 0 16 16" :width="size" :height="size" aria-hidden="true">
    <circle cx="8" cy="8" r="1.25" fill="currentColor" />
    <circle cx="8" cy="3.1" r="1.05" fill="currentColor" fill-opacity="0.85" />
    <circle cx="8" cy="12.9" r="1.05" fill="currentColor" fill-opacity="0.85" />
    <circle cx="3.6" cy="6.1" r="0.9" fill="currentColor" fill-opacity="0.65" />
    <circle cx="12.4" cy="9.9" r="0.9" fill="currentColor" fill-opacity="0.65" />
    <circle cx="12.1" cy="5.2" r="0.75" fill="currentColor" fill-opacity="0.5" />
    <circle cx="3.9" cy="10.8" r="0.75" fill="currentColor" fill-opacity="0.5" />
  </svg>
</template>
