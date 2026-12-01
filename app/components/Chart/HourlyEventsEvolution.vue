<script setup lang="ts">
import {
  VueUiXy,
  type VueUiXyConfig,
  type VueUiXyDatasetItem,
  type VueUiXyEmitSelectX,
} from 'vue-data-ui/vue-ui-xy'
import { useTooltipPosition } from 'vue-data-ui/composables'
import { useElementSize, useTimeout } from '@vueuse/core'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { round } from '~~/shared/utils/numbers'
import type {
  ActivityUnit,
  EventsEvolutionSeries,
} from '~~/shared/types/activity.ts'
import { EMPTY_HOUR_NOTE, SVG_ICON } from '~~/shared/utils/charts'
import { NAMED_CATEGORIES } from '~~/shared/utils/classifications'
import { formatTopTimezoneNote } from '~~/shared/utils/timezones'

dayjs.extend(utc)

import('vue-data-ui/style.css')

const {
  unit = 'percentage',
  useUtc = false,
  selectedHour,
} = defineProps<{
  unit?: ActivityUnit
  useUtc?: boolean
  /** Scan hour to keep highlighted after a click. No highlight when unset. */
  selectedHour?: string
}>()
const emit = defineEmits<{
  selectHour: [scanTime: string]
  hoverHour: [scanTime: string | null]
}>()

const { data: hourlyWindow, status } = useActivityHourlyWindow()

const ready = shallowRef(false)

useTimeout(200, {
  callback: () => (ready.value = true),
})

const isLoading = computed(() => status.value !== 'success')

const rootEl = shallowRef<HTMLElement | null>(null)
const colors = useColors(rootEl)
const isMobile = useIsMobile()

const MOBILE_SLICE_HOURS = 13

const scanTimes = computed(() => {
  return hourlyWindow.value?.scanTimes.slice(
    isMobile.value ? -MOBILE_SLICE_HOURS : 0,
  )
})

const countsByScanTime = computed(() => hourlyWindow.value?.countsByScanTime)

const prCounts = computed(() =>
  (scanTimes.value ?? []).map(
    (scanTime) => countsByScanTime.value?.[scanTime]?.total.count ?? 0,
  ),
)

const timezoneNotes = computed(() => {
  return (scanTimes.value ?? []).map((scanTime) => {
    return formatTopTimezoneNote(
      countsByScanTime.value?.[scanTime]?.topTimezone,
      scanTime,
    )
  })
})

const emptyHourIndexes = computed(() => {
  if (isLoading.value) {
    return new Set([])
  }

  return new Set(
    prCounts.value.flatMap((count, index) => {
      return count ? [] : [index]
    }),
  )
})

const scanTimesOffset = computed(() => {
  if (!isMobile.value) {
    return 0
  }
  const total = hourlyWindow.value?.scanTimes.length ?? 0
  return Math.max(0, total - MOBILE_SLICE_HOURS)
})

const chartRef = useTemplateRef('chartRef')
const tooltipPosition = useTooltipPosition(chartRef)

const chartContainer = useTemplateRef<HTMLElement>('chartContainer')
const { width, height } = useElementSize(chartContainer)

const hasStableChartDimensions = computed(
  () => width.value > 0 && height.value > 0,
)

const skeletonSeries = computed<number[]>(() => {
  const length = isMobile.value ? 13 : 25
  return Array.from({ length }, () => 50)
})

const rawDataset = computed<EventsEvolutionSeries[]>(() =>
  NAMED_CATEGORIES.map(({ name, category }) => ({
    name,
    category,
    series: isLoading.value
      ? skeletonSeries.value
      : (scanTimes.value ?? []).map(
          (scanTime) =>
            countsByScanTime.value?.[scanTime]?.[category][
              unit === 'percentage' ? 'percentage' : 'count'
            ] ?? 0,
        ),
    trends: (scanTimes.value ?? []).map(
      (scanTime) => countsByScanTime.value?.[scanTime]?.[category].trend ?? 0,
    ),
    counts: (scanTimes.value ?? []).map(
      (scanTime) => countsByScanTime.value?.[scanTime]?.[category].count ?? 0,
    ),
    totals: (scanTimes.value ?? []).map(
      (scanTime) => countsByScanTime.value?.[scanTime]?.total.count ?? 0,
    ),
    color: isLoading.value ? colors.value.border : colors.value[category],
    type: 'line',
    smooth: true,
    useArea: true,
  })),
)

const scaleMax = computed(() => {
  if (isLoading.value) {
    return 100
  }
  const values = rawDataset.value.flatMap((serie) =>
    (serie.series as Array<number | null>).map((point) => point ?? 0),
  )
  const max = values.length ? Math.max(...values) : 0

  if (unit === 'quantity') {
    return Math.max(1, max)
  }

  return Math.min(100, Math.max(10, Math.ceil(max / 10) * 10))
})

const dataset = computed<VueUiXyDatasetItem[]>(() =>
  rawDataset.value.map((serie) => ({
    ...serie,
    scaleMin: 0,
    scaleMax: scaleMax.value,
  })),
)

const hasSingleEntry = computed(() => dataset.value[0]?.series.length === 1)

const axisTimeFormat = 'HH:mm'

const hoveredIndex = ref<number | null>(null)

const config = computed<VueUiXyConfig>(() => ({
  events: {
    datapointEnter: ({ seriesIndex }) => {
      hoveredIndex.value = seriesIndex
      emit('hoverHour', scanTimes.value?.[seriesIndex] ?? null)
    },
    datapointLeave: clearHoveredHour,
  },
  useCssAnimation: false,
  transitions: {
    enable: ready.value,
    pauseOnDatasetChange: false,
  },
  chart: {
    userOptions: { show: false },
    zoom: { show: false },
    legend: { show: false },
    backgroundColor: colors.value.bg,
    color: colors.value.textMuted,
    width: Math.round(width.value),
    height: Math.round(height.value),
    padding: {
      left: 0,
      // VueUiXy reserves 6px on the right even without progression labels.
      right: -6,
      /**
       * Extra padding bottom is added on desktop to compensate the illusion of height difference between the daily and hourly charts, and avoid a CLS impression when switching between them; but not on mobile, where we need all the real estate we can use.
       */
      bottom: isMobile.value ? 0 : 36,
    },
    highlighter: {
      opacity: isLoading.value ? 0 : 1,
      color: colors.value.text,
      useLine: !isLoading.value,
    },
    tooltip: {
      show: !isLoading.value,
      backgroundColor: colors.value.bg,
      color: colors.value.text,
      borderColor: colors.value.border,
      backgroundOpacity: 30,
      position: tooltipPosition.value,
      offsetX: 24,
      offsetY: -64,
    },
    grid: {
      position: scanTimes.value?.length === 1 ? 'middle' : 'start',
      stroke: 'transparent',
      labels: {
        show: false,
        fontSize: 12,
        color: colors.value.textMuted,
        yAxis: {
          crosshairSize: 0,
          useIndividualScale: false,
          scaleMin: 0,
          scaleMax: scaleMax.value,
          formatter: ({ value }) =>
            `${round(Number(value), 0)}${unit === 'percentage' ? '%' : ''}`,
        },
        xAxisLabels: {
          show: true,
          color: colors.value.textMuted,
          fontSize: isMobile.value ? 10 : 12,
          values: scanTimes.value,
          datetimeFormatter: {
            enable: true,
            useUTC: useUtc,
            locale: 'en',
            options: {
              year: axisTimeFormat,
              month: axisTimeFormat,
              day: axisTimeFormat,
              hour: axisTimeFormat,
              minute: axisTimeFormat,
              second: axisTimeFormat,
            },
          },
        },
      },
    },
  },
  line: {
    radius: hasSingleEntry.value ? 4 : 0,
    useGradient: false,
    strokeWidth: isMobile.value ? 1 : 2,
    dot: {
      useSerieColor: true,
      fill: colors.value.bg,
      strokeWidth: 2,
    },
  },
}))

function formatScanTime(index: number) {
  const scanTime = scanTimes.value?.[index]

  if (!scanTime) {
    return ''
  }

  const time = useUtc ? dayjs.utc(scanTime) : dayjs(scanTime)
  return time.format(useUtc ? 'ddd, MMM D • HH:mm [UTC]' : 'ddd, MMM D • HH:mm')
}

const isChartHovered = shallowRef(false)

/**
 * Boilerplate for tooltip content switching
 */

function handleDatapointClick({ index }: VueUiXyEmitSelectX) {
  const scanTime = scanTimes.value?.[index]
  if (scanTime) {
    emit('selectHour', scanTime)
  }

  if (isMobile.value) {
    return // We don't drill down repo details on mobile
  }
  // TODO: uncomment when we're ready to use this feature
  // toggleTooltipView()
}

const showTooltipRepoBreakdown = shallowRef(false)

function resetTooltip() {
  showTooltipRepoBreakdown.value = false
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function toggleTooltipView() {
  showTooltipRepoBreakdown.value = !showTooltipRepoBreakdown.value
}

function clearHoveredHour() {
  hoveredIndex.value = null
  emit('hoverHour', null)
}

function handleChartMouseleave() {
  isChartHovered.value = false
  clearHoveredHour()
  resetTooltip()
}
</script>

<template>
  <div class="relative h-full w-full flex flex-col" :class="{ ready: ready }">
    <div
      ref="chartContainer"
      class="flex-1 h-full no-chart-transition"
      @mouseenter="isChartHovered = true"
      @mouseleave="handleChartMouseleave"
    >
      <ClientOnly>
        <Transition name="chart-fade" appear>
          <VueUiXy
            v-if="hasStableChartDimensions"
            ref="chartRef"
            :dataset
            :config
            @select-x="handleDatapointClick"
          >
            <template #area-gradient="{ series, id }">
              <linearGradient :id x1="0" x2="0" y1="0" y2="1">
                <stop
                  offset="0%"
                  :stop-color="series.color"
                  :stop-opacity="isLoading ? 0.05 : 0.3"
                />
                <stop offset="100%" :stop-color="colors.bg" stop-opacity="0" />
              </linearGradient>
            </template>

            <template #svg="{ svg }">
              <ChartPrVolumeLine
                v-if="!isLoading"
                :svg
                :counts="prCounts"
                :color="colors.textMuted"
                :background-color="colors.bg"
                :visible="isChartHovered || isMobile"
                :stroke-width="isMobile ? 1.5 : 2"
                :hovered-index="hoveredIndex"
              />

              <!-- SELECTED HOUR: same look as the hover highlighter, but it stays -->
              <template
                v-for="(plot, i) in svg?.data?.[0]?.plots"
                :key="`selected_${i}`"
              >
                <line
                  v-if="
                    !isLoading &&
                    selectedHour &&
                    scanTimes?.[i + svg.slicer.start] === selectedHour
                  "
                  :x1="plot.x"
                  :x2="plot.x"
                  :y1="svg.drawingArea.top"
                  :y2="svg.drawingArea.bottom"
                  :stroke="colors.text"
                  stroke-width="1"
                  stroke-dasharray="2"
                  stroke-linecap="round"
                  pointer-events="none"
                />
              </template>

              <!-- EMPTY HOURS -->
              <template
                v-for="(plot, i) in svg?.data?.[0]?.plots"
                :key="`empty_${i}`"
              >
                <g
                  v-if="emptyHourIndexes.has(i + svg.slicer.start)"
                  :transform="`translate(${plot.x}, ${svg.drawingArea.bottom - 22})`"
                  :color="colors.textMuted"
                  style="cursor: default"
                >
                  <ChartSvgIcon
                    :icon="SVG_ICON.triangleAlert"
                    :title="EMPTY_HOUR_NOTE"
                    :background="colors.bg"
                  />
                </g>
              </template>

              <text
                v-if="isLoading"
                :x="svg.drawingArea.left + svg.drawingArea.width / 2"
                :y="svg.drawingArea.top + svg.drawingArea.height / 4"
                :fill="colors.textMuted"
                :font-size="14"
                :stroke="colors.bg"
                :stroke-width="6"
                paint-order="stroke fill"
                stroke-linejoin="round"
                stroke-linecap="round"
                text-anchor="middle"
                dominant-baseline="middle"
              >
                Loading...
              </text>
            </template>

            <template #tooltip="{ datapoint, timeLabel, series }">
              <div class="flex flex-col tabular-nums">
                <ChartEventsEvolutionTooltipHeader
                  :time-label="formatScanTime(timeLabel.absoluteIndex)"
                />

                <!-- TODO: dedicated tooltip component for the repo drill view -->
                <!-- NOTE: it should have an equivalent width as the regular tooltip to avoid a big shift when toggling, because the tooltip will keep the same coordinates when its content changes -->
                <div
                  v-if="showTooltipRepoBreakdown"
                  class="max-w-[300px] text-xs"
                >
                  <!-- Additional content added to the dataset computed property will be surfaced in the exposed datapoint -->
                  {{ datapoint }}
                </div>

                <ChartEventsEvolutionTooltipTable
                  v-else
                  :tooltip-slot-props="{ datapoint, timeLabel, series }"
                  :colors
                  :can-compare="timeLabel.absoluteIndex > 0"
                  :raw-dataset="rawDataset"
                  :pr-counts="prCounts"
                  :unit
                >
                  <template #thead>
                    <th class="px-2 text-center">vs Hour-1</th>
                    <th class="px-2 text-left">Trend</th>
                  </template>
                </ChartEventsEvolutionTooltipTable>

                <div
                  v-if="
                    timezoneNotes[timeLabel.absoluteIndex] ||
                    emptyHourIndexes.has(timeLabel.absoluteIndex)
                  "
                  class="mt-2 flex flex-col gap-2 text-xs text-ui-muted"
                >
                  <ChartEventsEvolutionTimezoneNote
                    :note="timezoneNotes[timeLabel.absoluteIndex]"
                  />

                  <ChartEventsEvolutionTooltipNote
                    v-if="emptyHourIndexes.has(timeLabel.absoluteIndex)"
                    icon="i-lucide:triangle-alert"
                    :text="EMPTY_HOUR_NOTE"
                  />
                </div>
                <slot
                  name="tooltip-footer"
                  :scan-time="scanTimes?.[timeLabel.absoluteIndex]"
                />
              </div>
            </template>

            <template
              #time-label="{ x, y, content, fontSize, fill, absoluteIndex }"
            >
              <text
                v-if="
                  !isLoading &&
                  (absoluteIndex + scanTimesOffset) % (isMobile ? 3 : 6) ===
                    0 &&
                  ![0, (scanTimes?.length ?? 1) - 1].includes(absoluteIndex)
                "
                :x="x"
                :y="y + fontSize * 2"
                :font-size="fontSize"
                :fill
                text-anchor="start"
                :opacity="isChartHovered || isMobile || selectedHour ? 1 : 0"
                class="time-label"
              >
                {{ content }}
              </text>
            </template>
          </VueUiXy>
        </Transition>
      </ClientOnly>
    </div>
  </div>
</template>

<style scoped>
:deep(.vue-data-ui-component path),
:deep(.vue-data-ui-component circle) {
  transition: none !important;
}
.ready :deep(.vue-data-ui-component path) {
  transition: all 0.2s !important;
}
:deep(.vue-ui-xy-svg) {
  overflow: visible; /** for last time label cropping issue  */
}

.chart-fade-enter-active {
  transition: opacity 300ms ease;
}

.chart-fade-enter-from {
  opacity: 0;
}

.chart-fade-enter-to {
  opacity: 1;
}

.time-label {
  transition: all 250ms ease !important;
}
</style>
