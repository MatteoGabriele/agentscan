<script setup lang="ts">
const { login, name, classification } = HOME_EXAMPLES.account

const { classificationDetails } = useClassificationDetails(classification)
const { scoreStyle } = useScoreStyle(classification)
</script>

<template>
  <HomePreviewTile
    icon="i-lucide:user-round"
    label="An account"
    format="username"
    :to="{ name: 'user-name', params: { name: login } }"
    link-label="See the full analysis"
    :highlight="scoreStyle.border"
  >
    <div
      class="flex items-center gap-3 pb-4 mb-3 border-b border-ui-border-subtle/40"
    >
      <img
        :src="`https://github.com/${login}.png?size=112`"
        :alt="`Avatar of ${login}`"
        width="56"
        height="56"
        class="size-14 rounded-full bg-ui-bg"
      />
      <div class="min-w-0">
        <p class="font-mono">{{ name }}</p>
        <p class="text-sm text-ui-muted">@{{ login }}</p>
      </div>
    </div>

    <CommonClassificationHeading :classification level="h4" />
    <p class="text-sm text-pretty">{{ classificationDetails.description }}</p>
    <p class="mt-2 text-xs text-ui-muted">Example result</p>
  </HomePreviewTile>
</template>
