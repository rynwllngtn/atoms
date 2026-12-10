<script setup lang="ts">
import ModelControls from '@/components/ModelControls.vue'
import type { ModelId } from '@/engine/types'

const props = defineProps<{
  modelId: ModelId
}>()
</script>

<template>
  <ModelControls :model-id="props.modelId" />
</template>