<script setup lang="ts" generic="ToggleValue extends string | number | boolean">
type ToggleOptions<T> = {
  value: T
  label: string
  caption?: string
}

const props = defineProps<{
  options: ToggleOptions<ToggleValue>[]
  label: string
}>()

const selected = defineModel<ToggleValue>()
const selectedToggleCaption = computed<string | undefined>(() => {
  return props.options.find((option) => option.value === selected.value)
    ?.caption
})

const trackEvent = useTrackEvent()

function select(value: ToggleValue) {
  if (value === selected.value) {
    return
  }

  selected.value = value
  trackEvent('toggle_change', { toggle: props.label, value })
}
</script>

<template>
  <div
    role="group"
    :aria-label="label"
    class="inline-flex gap-0.5 rounded-full border border-ui-border-subtle/40 p-0.5"
  >
    <button
      v-for="option in options"
      :key="String(option.value)"
      type="button"
      :aria-pressed="selected === option.value"
      class="rounded-full px-3 py-0.5 text-xs font-medium transition-colors"
      :class="
        selected === option.value
          ? 'bg-ui-border/30 text-ui-text'
          : 'text-ui-muted hover:bg-ui-border/15 hover:text-ui-text'
      "
      @click="select(option.value)"
    >
      {{ option.label }}
    </button>
  </div>

  <p v-if="selectedToggleCaption" class="text-xs text-ui-muted">
    {{ selectedToggleCaption }}
  </p>
</template>
