/** Seconds on the timeline, or relative to the start of each target clip. */
export interface ClipRange {
  basis: 'clip' | 'timeline'
  start_s: number
  end_s: number
}

export const RANGE_OPS = new Set([
  'trim', 'move', 'remove', 'set_volume', 'set_transform', 'set_motion', 'set_effects', 'update_text',
])

export function parseClipRange(value: unknown): ClipRange {
  if (!value || typeof value !== 'object') throw new Error('An edit range needs a start and end.')
  const { basis, start_s, end_s } = value as Partial<ClipRange>
  if (basis !== 'clip' && basis !== 'timeline') throw new Error('An edit range must use clip or timeline time.')
  if (typeof start_s !== 'number' || typeof end_s !== 'number' ||
      !Number.isFinite(start_s) || !Number.isFinite(end_s) || start_s < 0 || end_s <= start_s) {
    throw new Error('An edit range must end after its non-negative start time.')
  }
  return { basis, start_s, end_s }
}
