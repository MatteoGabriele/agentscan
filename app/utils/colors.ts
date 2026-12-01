export type RGB = {
  r: number
  g: number
  b: number
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

export function hexToRgb(hex: string) {
  const cleaned = hex.replace('#', '')

  if (!/^[0-9A-Fa-f]{6}$/.test(cleaned)) {
    throw new Error(`Invalid hex color: ${hex}`)
  }

  return {
    r: parseInt(cleaned.slice(0, 2), 16),
    g: parseInt(cleaned.slice(2, 4), 16),
    b: parseInt(cleaned.slice(4, 6), 16),
  }
}

export function rgbToHex({ r, g, b }: RGB) {
  return (
    '#' +
    [r, g, b]
      .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
      .join('')
  )
}

export function interpolate(from: RGB, to: RGB, amount: number) {
  return {
    r: from.r + (to.r - from.r) * amount,
    g: from.g + (to.g - from.g) * amount,
    b: from.b + (to.b - from.b) * amount,
  }
}

export function interpolateHexColors({
  colors,
  ratio,
}: {
  colors: string[]
  ratio: number
}): string {
  if (!Array.isArray(colors)) {
    throw new Error('colors must be an array with at least 2 hex colors')
  }

  if (colors.length === 1) {
    return colors[0]!
  }

  const normalizedRatio = clamp(ratio, 0, 1)
  const rgbColors = colors.map(hexToRgb)
  const segmentCount = rgbColors.length - 1
  const scaledRatio = normalizedRatio * segmentCount
  const segmentIndex = Math.min(Math.floor(scaledRatio), segmentCount - 1)
  const localRatio = scaledRatio - segmentIndex
  const startColor = rgbColors[segmentIndex]!
  const endColor = rgbColors[segmentIndex + 1]!

  return rgbToHex(interpolate(startColor, endColor, localRatio))
}

function srgbToLinear(channel: number) {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(value: number) {
  const channel =
    value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055
  return clamp(channel * 255, 0, 255)
}

function rgbToOklab({ r, g, b }: RGB) {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

function oklabToRgb({ L, a, b }: { L: number; a: number; b: number }): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

/**
 * Mixes two hex colors in OKLab, like CSS `color-mix(in oklab, to amount%, from)`.
 * Useful where CSS color-mix is unavailable, such as canvas fill styles.
 */
export function mixHexOklab(from: string, to: string, amount: number) {
  const start = rgbToOklab(hexToRgb(from))
  const end = rgbToOklab(hexToRgb(to))
  const t = clamp(amount, 0, 1)
  return rgbToHex(
    oklabToRgb({
      L: start.L + (end.L - start.L) * t,
      a: start.a + (end.a - start.a) * t,
      b: start.b + (end.b - start.b) * t,
    }),
  )
}

function relativeLuminance({ r, g, b }: RGB) {
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  )
}

/**
 * WCAG contrast ratio between two colors, from 1 (identical) to 21 (black on white).
 */
export function getContrastRatio(first: RGB, second: RGB) {
  const [lighter, darker] = [
    relativeLuminance(first),
    relativeLuminance(second),
  ].sort((a, b) => b - a)
  return (lighter! + 0.05) / (darker! + 0.05)
}
