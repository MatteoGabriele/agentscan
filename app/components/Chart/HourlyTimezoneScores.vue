<script setup lang="ts">
import { identityConfig } from '@unveil/identity'
import { useDevicePixelRatio, useElementSize } from '@vueuse/core'
import type { ActivityUnit } from '~~/shared/types/activity'
import {
  getNightPoleY,
  getSubsolarPoint,
  getTerminatorPoints,
} from '~~/shared/utils/solar'
import { formatLocalHour, formatUtcOffset } from '~~/shared/utils/timezones'

const { data: hourlyWindow, status } = useActivityHourlyWindow()
const scanTimes = computed(() => hourlyWindow.value?.scanTimes ?? [])
const selectedHour = shallowRef('')
const hoveredHour = shallowRef<string | null>(null)
const unit = shallowRef<ActivityUnit>('percentage')
const scanTime = computed(() => {
  const hour = hoveredHour.value ?? selectedHour.value
  return scanTimes.value.includes(hour) ? hour : (scanTimes.value.at(-1) ?? '')
})

const dropdownHour = computed({
  get: () => scanTime.value,
  set: (hour: string) => {
    selectedHour.value = hour
  },
})

/** Clicking the selected hour again clears the selection. */
function toggleSelectedHour(hour: string) {
  selectedHour.value = selectedHour.value === hour ? '' : hour
}

const hourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// Natural Earth time zones and land, simplified and projected as (longitude + 180, 90 - latitude).
// Paths use relative commands at 0.01° precision (~112 KB, ~43 KB gzipped);
// loaded in the browser only, after the page mounts.
type WorldPaths = {
  land: string
  zones: Array<{ offset: number; path: string }>
}
const world = shallowRef<WorldPaths | null>(null)

const rootEl = shallowRef<HTMLElement | null>(null)
const colors = useColors(rootEl)

const worldError = shallowRef(false)

async function loadWorld() {
  worldError.value = false
  try {
    world.value = (await import('~/assets/world-timezone-paths.json')).default
  } catch {
    worldError.value = true
  }
}

onMounted(() => {
  rootEl.value = document.documentElement
  loadWorld()
})

const offsets = computed(
  () => new Set(world.value?.zones.map(({ offset }) => offset)),
)
const scoreByOffset = computed(() => {
  const stats = new Map<number, { sum: number; count: number }>()

  for (const { created_at, score, timezone } of hourlyWindow.value?.results ??
    []) {
    if (
      created_at !== scanTime.value ||
      timezone == null ||
      !offsets.value.has(timezone) ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > 100
    ) {
      continue
    }

    const tally = stats.get(timezone) ?? { sum: 0, count: 0 }
    tally.sum += score
    tally.count++
    stats.set(timezone, tally)
  }

  return stats
})

const mixedScore =
  (identityConfig.THRESHOLD_SUSPICIOUS + identityConfig.THRESHOLD_HUMAN) / 2

// Hex rather than CSS color-mix, so the same color works on the canvas too.
// Only called client-side, once the theme colors and map data are available.
function scoreColor(score: number) {
  const { automation, mixed, organic } = colors.value
  if (score <= mixedScore) {
    return mixHexOklab(automation, mixed, score / mixedScore)
  }
  return mixHexOklab(mixed, organic, (score - mixedScore) / (100 - mixedScore))
}

const mappedPrCount = computed(() =>
  Array.from(scoreByOffset.value.values()).reduce(
    (total, { count }) => total + count,
    0,
  ),
)

const scoredPrCount = computed(
  () =>
    hourlyWindow.value?.countsByScanTime[scanTime.value]?.total.count ??
    mappedPrCount.value,
)

// Every time zone in the data is on the map, so scored PRs that are not
// mapped are the ones without a time zone estimate.
const unmappedPrCount = computed(() =>
  Math.max(0, scoredPrCount.value - mappedPrCount.value),
)

const maxZoneCount = computed(() =>
  Math.max(
    1,
    ...Array.from(scoreByOffset.value.values(), ({ count }) => count),
  ),
)

function prCount(count: number) {
  return `${count} ${count === 1 ? 'PR' : 'PRs'}`
}

const zones = computed(() =>
  (world.value?.zones ?? []).map(({ offset }) => {
    const stats = scoreByOffset.value.get(offset)
    const label = formatUtcOffset(offset)

    if (!stats) {
      return {
        offset,
        fill: 'none',
        count: 0,
        score: 0,
        label: `${label}, no scored PRs`,
      }
    }

    const score = stats.sum / stats.count
    return {
      offset,
      fill: scoreColor(score),
      count: stats.count,
      score,
      label: `${label}, average ${score.toFixed(1)} out of 100 across ${prCount(stats.count)}`,
    }
  }),
)

const scoredZones = computed(() => zones.value.filter(({ count }) => count))

const mostCommonMappedZone = computed(() => {
  const topTimezone =
    hourlyWindow.value?.countsByScanTime[scanTime.value]?.topTimezone
  // Not parseUtcOffset: it only accepts whole hours, and the map has fractional zones.
  const offset = topTimezone ? Number(topTimezone) : Number.NaN
  return scoredZones.value.find((zone) => zone.offset === offset) ?? null
})

const hoveredOffset = shallowRef<number | null>(null)
const activeZone = computed(() => {
  const offset =
    hoveredOffset.value ?? mostCommonMappedZone.value?.offset ?? null
  return offset === null
    ? null
    : (zones.value.find((zone) => zone.offset === offset) ?? null)
})

// Count strip: one bar per scored offset at its nominal longitude (offset × 15°).
// Fractional and beyond-±12 offsets get narrow bars drawn on top so they stay visible.
// ±12 sit at opposite edges and are clipped to a half-width bar inside the strip.
const countBars = computed(() =>
  scoredZones.value
    .map(({ offset, count, fill }) => {
      const narrow = !Number.isInteger(offset) || Math.abs(offset) > 12
      const width = narrow ? 3.5 : 15
      const center = offset * 15 + 180 - (offset > 12 ? 360 : 0)
      const left = Math.max(0, center - width / 2)
      const right = Math.min(360, center + width / 2)
      // Tallest bar stops short of the top so its hover outline isn't clipped.
      const height = Math.max(4, (count / maxZoneCount.value) * 88)
      return {
        offset,
        narrow,
        fill,
        x: left,
        width: right - left,
        y: 100 - height,
        height,
      }
    })
    .sort((a, b) => Number(a.narrow) - Number(b.narrow)),
)

const hoveredBar = computed(() =>
  countBars.value.find((bar) => bar.offset === hoveredOffset.value),
)

const axisLabels = [-9, -6, -3, 0, 3, 6, 9].map((offset) => ({
  offset,
  text: offset === 0 ? 'UTC' : formatUtcOffset(offset).slice(3),
  left: `${((offset * 15 + 180) / 360) * 100}%`,
}))

// Map area in projected units, cropped to 83°N–56°S: drops Antarctica,
// keeps northern Greenland and Cape Horn.
const MAP_TOP = 7
const MAP_WIDTH = 360
const MAP_HEIGHT = 139

// Path2D only exists in the browser; `world` is only set after mount.
const mapPaths = computed(() => {
  if (!world.value) {
    return null
  }

  const outlines = new Path2D()
  const zonePaths = new Map<number, Path2D>()
  for (const { offset, path } of world.value.zones) {
    const zonePath = new Path2D(path)
    zonePaths.set(offset, zonePath)
    outlines.addPath(zonePath)
  }

  return { land: new Path2D(world.value.land), outlines, zones: zonePaths }
})

const mapFrame = useTemplateRef<HTMLElement>('mapFrame')
const mapCanvas = useTemplateRef<HTMLCanvasElement>('mapCanvas')
const { width: mapWidth } = useElementSize(mapFrame)
const { pixelRatio } = useDevicePixelRatio()

const sun = computed(() =>
  scanTime.value ? getSubsolarPoint(new Date(scanTime.value)) : null,
)

/** Scales projected units to canvas pixels and returns that scale. */
function applyMapTransform(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
) {
  const scale = canvas.width / MAP_WIDTH
  context.setTransform(scale, 0, 0, scale, 0, -MAP_TOP * scale)
  return scale
}

/**
 * Sizes a map canvas to the frame and screen density, clears it and sets the
 * map transform. Returns null until the canvas and map frame are ready.
 */
function prepareCanvas(canvas: HTMLCanvasElement | null) {
  const context = canvas?.getContext('2d')
  if (!canvas || !context || !mapWidth.value) {
    return null
  }

  const width = Math.round(mapWidth.value * pixelRatio.value)
  const height = Math.round((width * MAP_HEIGHT) / MAP_WIDTH)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }

  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, width, height)
  const scale = applyMapTransform(context, canvas)
  // One CSS pixel, in projected units, for hairline strokes.
  return { context, scale, cssPixel: pixelRatio.value / scale }
}

function drawMap() {
  const paths = mapPaths.value
  const prepared = paths && prepareCanvas(mapCanvas.value)
  if (!paths || !prepared) {
    return
  }
  const { context, scale, cssPixel } = prepared

  context.fillStyle = colors.value.cardStrong
  context.fill(paths.land, 'evenodd')

  context.save()
  context.clip(paths.land, 'evenodd')
  for (const zone of scoredZones.value) {
    const path = paths.zones.get(zone.offset)
    if (path) {
      context.fillStyle = zone.fill
      context.fill(path, 'evenodd')
    }
  }
  context.restore()

  // Night is shaded on the ocean only: darkening the land fills would shift
  // them off the score scale.
  const terminator = new Path2D()
  if (sun.value) {
    for (const [x, y] of getTerminatorPoints(sun.value)) {
      terminator.lineTo(x, y)
    }
    const night = new Path2D(terminator)
    const poleY = getNightPoleY(sun.value)
    night.lineTo(MAP_WIDTH, poleY)
    night.lineTo(0, poleY)
    night.closePath()

    const ocean = new Path2D()
    ocean.rect(0, 0, MAP_WIDTH, 180)
    ocean.addPath(paths.land)

    context.save()
    context.clip(ocean, 'evenodd')
    context.fillStyle = colors.value.bg
    context.fill(night)
    context.restore()
  }

  context.lineJoin = 'round'
  context.strokeStyle = colors.value.border
  context.globalAlpha = 0.6
  context.lineWidth = 0.5 * cssPixel
  context.stroke(paths.outlines)
  context.globalAlpha = 1
  context.lineWidth = 0.6 * cssPixel
  context.stroke(paths.land)

  if (sun.value) {
    // Day/night line across land and ocean, plus the point under the sun.
    context.strokeStyle = colors.value.textMuted
    context.lineWidth = cssPixel
    context.setLineDash([3 * cssPixel, 3 * cssPixel])
    context.stroke(terminator)
    context.setLineDash([])

    const sunX = sun.value.longitude + 180
    const sunY = 90 - sun.value.latitude
    context.beginPath()
    context.arc(sunX, sunY, 3.5 * cssPixel, 0, 2 * Math.PI)

    // Outline the dot in the background color when what is under it (such as
    // a light land fill) is too close to the dot's own color to see it.
    const [red, green, blue, alpha] = context.getImageData(
      Math.round(sunX * scale),
      Math.round((sunY - MAP_TOP) * scale),
      1,
      1,
    ).data
    const dotColor = hexToRgb(colors.value.text)
    if (
      alpha &&
      getContrastRatio(dotColor, { r: red!, g: green!, b: blue! }) < 3
    ) {
      context.strokeStyle = colors.value.bg
      context.lineWidth = 2 * cssPixel
      context.stroke()
    }

    context.fillStyle = colors.value.text
    context.fill()
  }
}

watch([mapPaths, scoredZones, colors, mapWidth, pixelRatio, sun], drawMap, {
  flush: 'post',
})

// The hovered zone's outline lives on its own canvas on top of the map, so
// hovering only redraws one path instead of the whole map.
const highlightCanvas = useTemplateRef<HTMLCanvasElement>('highlightCanvas')

function drawHighlight() {
  const prepared = prepareCanvas(highlightCanvas.value)
  const path =
    hoveredOffset.value === null
      ? undefined
      : mapPaths.value?.zones.get(hoveredOffset.value)
  if (!prepared || !path) {
    return
  }

  const { context, cssPixel } = prepared
  context.lineJoin = 'round'
  context.strokeStyle = colors.value.text
  context.lineWidth = 1.3 * cssPixel
  context.stroke(path)
}

watch([hoveredOffset, mapPaths, colors, mapWidth, pixelRatio], drawHighlight, {
  flush: 'post',
})

function zoneAt(x: number, y: number) {
  const canvas = mapCanvas.value
  const paths = mapPaths.value
  const context = canvas?.getContext('2d')
  if (!canvas || !context || !paths || !mapWidth.value) {
    return null
  }

  applyMapTransform(context, canvas)
  const ratio = canvas.width / mapWidth.value
  for (const [offset, path] of paths.zones) {
    if (context.isPointInPath(path, x * ratio, y * ratio, 'evenodd')) {
      return offset
    }
  }
  return null
}

let pointerFrame = 0
function handleMapPointerMove({ offsetX, offsetY }: PointerEvent) {
  cancelAnimationFrame(pointerFrame)
  pointerFrame = requestAnimationFrame(() => {
    hoveredOffset.value = zoneAt(offsetX, offsetY)
  })
}

function clearHoveredOffset() {
  cancelAnimationFrame(pointerFrame)
  hoveredOffset.value = null
}

onBeforeUnmount(() => cancelAnimationFrame(pointerFrame))

const keyboardZones = computed(() =>
  scoredZones.value.toSorted((a, b) => a.offset - b.offset),
)

function handleMapKeydown(event: KeyboardEvent) {
  const step =
    event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const list = keyboardZones.value
  if (!step || !list.length) {
    return
  }

  event.preventDefault()
  // A queued pointer update would otherwise overwrite the keyboard choice.
  cancelAnimationFrame(pointerFrame)
  const current = list.findIndex(
    ({ offset }) => offset === activeZone.value?.offset,
  )
  const next =
    current === -1
      ? step > 0
        ? 0
        : list.length - 1
      : (current + step + list.length) % list.length
  hoveredOffset.value = list[next]!.offset
}
</script>

<template>
  <section class="flex flex-col gap-3">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 class="text-xl font-semibold">Hourly PR scores by time zone</h2>
        <p class="text-sm text-ui-muted" aria-live="polite">
          Average PR score per UTC offset. Bars show PR count. The dashed line
          and darker ocean show night. The dot is where the sun is overhead.
          <template v-if="worldError">
            The map could not be loaded.
            <button
              type="button"
              class="underline hover:text-ui-text transition-colors"
              @click="loadWorld"
            >
              Try again
            </button>
          </template>
          <template v-else-if="status === 'pending' || !world"
            >Loading…</template
          >
          <template v-else-if="status === 'error'"
            >Hourly activity is unavailable.</template
          >
          <template v-else-if="!scoreByOffset.size">
            No mapped PRs this hour.
          </template>
          <template v-else>
            {{ mappedPrCount }} of {{ scoredPrCount }} scored PRs
            mapped<template v-if="unmappedPrCount">
              ({{ unmappedPrCount }}
              {{ unmappedPrCount === 1 ? 'has' : 'have' }} no time zone
              estimate)</template
            >.
          </template>
        </p>
      </div>
      <label class="flex items-center gap-2 text-sm">
        Hour (UTC)
        <select
          class="rounded border border-ui-border bg-ui-card px-2 py-1 text-ui-text"
          v-model="dropdownHour"
          :disabled="!scanTimes.length"
        >
          <option v-if="!scanTimes.length" value="">No hours available</option>
          <option v-for="hour in scanTimes" :key="hour" :value="hour">
            {{ hourFormatter.format(new Date(hour)) }}
          </option>
        </select>
      </label>
    </div>

    <div>
      <div class="mb-1.5 flex flex-wrap items-center justify-between gap-x-4">
        <p class="min-h-5 text-sm" aria-live="polite">
          <template v-if="activeZone">
            <span class="text-ui-muted">
              {{ hoveredOffset === null ? 'Busiest zone:' : 'Selected zone:' }}
            </span>
            <span
              class="mr-1 ml-1.5 inline-block size-2 rounded-full"
              :style="{
                backgroundColor: activeZone.count
                  ? activeZone.fill
                  : 'transparent',
                boxShadow: activeZone.count
                  ? undefined
                  : 'inset 0 0 0 1px var(--border)',
              }"
              aria-hidden="true"
            />
            <span class="font-semibold">{{
              formatUtcOffset(activeZone.offset)
            }}</span>
            <span class="text-ui-muted">
              <template v-if="scanTime">
                · {{ formatLocalHour(scanTime, activeZone.offset) }} local
              </template>
              <template v-if="!activeZone.count"> · no scored PRs</template>
              <template v-else>
                · {{ prCount(activeZone.count) }} · avg score
                {{ activeZone.score.toFixed(1) }} / 100
              </template>
            </span>
          </template>
        </p>
        <div
          class="flex items-center gap-2 text-xs text-ui-muted"
          role="img"
          aria-label="Color scale from 0, automation, through mixed, to 100, organic"
        >
          <span aria-hidden="true">0 · Automation</span>
          <div
            class="score-ramp h-1.5 w-20 rounded-full"
            :style="{ '--mixed-stop': mixedScore + '%' }"
          />
          <span aria-hidden="true">Organic · 100</span>
        </div>
      </div>

      <div
        class="overflow-hidden rounded-lg border border-ui-border bg-ui-card"
        @mouseleave="hoveredOffset = null"
      >
        <div
          ref="mapFrame"
          class="relative w-full"
          :style="{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }"
        >
          <canvas
            ref="mapCanvas"
            class="timezone-map absolute inset-0 size-full"
            tabindex="0"
            role="img"
            aria-label="World map of hourly average PR scores by estimated UTC offset. Use the left and right arrow keys to step through time zones."
            @pointermove="handleMapPointerMove"
            @pointerleave="clearHoveredOffset"
            @keydown="handleMapKeydown"
            @blur="clearHoveredOffset"
          />
          <canvas
            ref="highlightCanvas"
            class="pointer-events-none absolute inset-0 size-full"
            aria-hidden="true"
          />
        </div>
        <ul class="sr-only">
          <li v-for="zone in keyboardZones" :key="zone.offset">
            {{ zone.label }}
          </li>
        </ul>

        <svg
          class="count-strip block h-7 w-full border-t border-ui-border"
          viewBox="0 0 360 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <rect
            v-for="bar in countBars"
            :key="bar.offset"
            class="count-bar"
            :x="bar.x"
            :y="bar.y"
            :width="bar.width"
            :height="bar.height"
            :fill="bar.fill"
            @mouseenter="hoveredOffset = bar.offset"
            @mouseleave="hoveredOffset = null"
          />
          <!-- Drawn after every bar so neighbouring bars can't cover it. -->
          <rect
            v-if="hoveredBar"
            class="count-bar-outline"
            :x="hoveredBar.x"
            :y="hoveredBar.y"
            :width="hoveredBar.width"
            :height="hoveredBar.height"
          />
        </svg>
        <div class="relative h-4 text-[10px] text-ui-muted" aria-hidden="true">
          <span
            v-for="label in axisLabels"
            :key="label.offset"
            class="absolute top-0 -translate-x-1/2 leading-4 tabular-nums"
            :style="{ left: label.left }"
          >
            {{ label.text }}
          </span>
        </div>
      </div>
    </div>

    <div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="font-semibold">Hourly Ecosystem Activity</h3>
          <p class="text-xs text-ui-muted">
            <template v-if="selectedHour">
              Selected: {{ hourFormatter.format(new Date(selectedHour)) }} UTC.
              Click it again or
              <button
                type="button"
                class="underline hover:text-ui-text transition-colors"
                @click="selectedHour = ''"
              >
                clear the selection
              </button>
              to follow the latest hour.
            </template>
            <template v-else>
              Hover to preview an hour in UTC. Click to keep it selected.
            </template>
          </p>
        </div>
        <ActivityUnitToggle v-model="unit" />
      </div>
      <div class="h-[240px] sm:h-[300px]">
        <ChartHourlyEventsEvolution
          :unit
          use-utc
          :selected-hour="selectedHour"
          @hover-hour="hoveredHour = $event"
          @select-hour="toggleSelectedHour"
        >
          <template #tooltip-footer="{ scanTime: tooltipHour }">
            <p
              v-if="tooltipHour === scanTime"
              class="mt-2 text-xs text-ui-muted"
            >
              Classification
              {{ unit === 'percentage' ? 'percentages' : 'counts' }} cover all
              scored PRs this hour.
              <template v-if="mostCommonMappedZone">
                <br />
                <span
                  class="mr-1 inline-block size-2 rounded-full"
                  :style="{ backgroundColor: mostCommonMappedZone.fill }"
                  aria-hidden="true"
                />
                {{ formatUtcOffset(mostCommonMappedZone.offset) }} on the map
                averages {{ mostCommonMappedZone.score.toFixed(1) }}/100 across
                {{ prCount(mostCommonMappedZone.count) }}.
              </template>
            </p>
          </template>
        </ChartHourlyEventsEvolution>
      </div>
    </div>
  </section>
</template>

<style scoped>
.timezone-map:focus-visible {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.count-bar {
  vector-effect: non-scaling-stroke;
  stroke: var(--card);
  stroke-width: 1px;
}

.count-bar-outline {
  vector-effect: non-scaling-stroke;
  fill: none;
  stroke: var(--text);
  stroke-width: 1.3px;
  pointer-events: none;
}

.score-ramp {
  background: linear-gradient(
    90deg in oklab,
    var(--automation),
    var(--mixed) var(--mixed-stop),
    var(--organic)
  );
}
</style>
