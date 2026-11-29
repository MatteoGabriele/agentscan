<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  icon: string
  label: string
  format?: string
  to: RouteLocationRaw
  linkLabel: string
  highlight?: string
}>()
</script>

<template>
  <article
    class="flex flex-col gap-4 min-w-0 rounded-3 bg-ui-card"
    :class="
      highlight
        ? ['border-2 p-[calc(1.5rem-1px)] lg:py-[calc(3rem-1px)]', highlight]
        : 'border border-ui-border/40 p-5'
    "
  >
    <header class="min-h-6 flex items-center justify-between gap-2 text-xs">
      <h3 class="flex items-center gap-1.5 text-ui-muted">
        <span :class="icon" aria-hidden="true" />
        {{ label }}
      </h3>
      <code
        v-if="format"
        class="rounded-full border border-ui-border/40 px-2 py-0.5 text-ui-muted"
      >
        {{ format }}
      </code>
    </header>

    <div class="flex-1 flex flex-col gap-1">
      <slot />
    </div>

    <NuxtLink
      :to
      class="self-start inline-flex items-center gap-1 text-sm underline underline-offset-4 decoration-ui-border hover:decoration-ui-text"
    >
      {{ linkLabel }}
      <span class="i-lucide:arrow-right text-xs" aria-hidden="true" />
    </NuxtLink>
  </article>
</template>
