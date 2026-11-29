<script setup lang="ts">
import { REPO_REPORT_PERIOD_DAYS } from '~~/shared/utils/repo-report'

const repo = HOME_EXAMPLES.repository

const { data: report, error } = useRepoReport(repo, {
  lazy: true,
  server: false,
})
const { classification, summary } = useRepoReportSummary(report)

const isLoading = computed<boolean>(() => !report.value && !error.value)
</script>

<template>
  <HomePreviewTile
    icon="i-lucide:book-search"
    label="A repository"
    format="owner/repo"
    :to="`/scan/${repo}`"
    :link-label="`Scan ${repo}`"
  >
    <p class="font-mono">{{ repo }}</p>
    <p class="text-xs text-ui-muted">Past {{ REPO_REPORT_PERIOD_DAYS }} days</p>

    <div v-if="isLoading" class="mt-3 flex flex-col gap-2" aria-hidden="true">
      <Skeleton width="w-3/4" height="h-7" />
      <Skeleton height="h-4" />
      <Skeleton width="w-2/3" height="h-4" />
    </div>

    <template v-else-if="summary">
      <CommonClassificationHeading
        :classification
        :label="summary.label"
        level="h4"
        class="mt-3"
      />
      <p class="text-sm text-pretty">{{ summary.text }}</p>
    </template>

    <p class="mt-2 text-xs text-ui-muted text-pretty">
      This reflects the accounts opening pull requests, not the project.
    </p>
  </HomePreviewTile>
</template>
