/** Returns the value when it is a string, otherwise undefined. */
export function readString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  return value
}
