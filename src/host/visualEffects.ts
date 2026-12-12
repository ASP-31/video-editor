const settings = {
  blur: { min: 0, max: 64, neutral: 0 },
  glow: { min: 0, max: 1, neutral: 0 },
  brightness: { min: 0, max: 2, neutral: 1 },
  contrast: { min: 0, max: 2, neutral: 1 },
  saturation: { min: 0, max: 2, neutral: 1 },
  warmth: { min: -1, max: 1, neutral: 0 },
}

type EffectProperty = keyof typeof settings
export type VisualEffects = Partial<Record<EffectProperty, number>>

export function parseVisualEffects(value: unknown): VisualEffects | null {
  if (value === null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Set effects to an object, or null to clear them.')
  }
  const effects: VisualEffects = {}
  for (const [name, amount] of Object.entries(value)) {
    if (!Object.hasOwn(settings, name)) throw new Error(`Unknown visual effect: ${name}.`)
    const property = name as EffectProperty
    const { min, max } = settings[property]
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < min || amount > max) {
      throw new Error(`${name} must be between ${min} and ${max}.`)
    }
    effects[property] = amount
  }
  if (Object.keys(effects).length === 0) throw new Error('Set at least one visual effect.')
  return effects
}

export function readVisualEffects(clip: object): VisualEffects | undefined {
  const { hostEffects } = clip as { hostEffects?: VisualEffects | null }
  return hostEffects ?? undefined
}

export function mergeVisualEffects(clip: object, patch: VisualEffects | null): VisualEffects | null {
  if (patch === null) return null
  const next = { ...readVisualEffects(clip), ...patch }
  for (const name of Object.keys(settings) as EffectProperty[]) {
    if (next[name] === settings[name].neutral) delete next[name]
  }
  return Object.keys(next).length ? next : null
}
