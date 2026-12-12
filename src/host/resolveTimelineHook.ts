import { resolveTimeline as resolveElahTimeline } from 'host-motion-raw'
import { projectAtFrame, type MotionProject } from './motion.ts'
import { readVisualEffects, type VisualEffects } from './visualEffects.ts'

export function resolveTimeline(frame: number, project: MotionProject) {
  const scene = resolveElahTimeline(frame, projectAtFrame(frame, project))
  let effectsByClip: Map<string, VisualEffects> | undefined
  for (const clips of Object.values(project.clips)) {
    for (const clip of clips) {
      const effects = readVisualEffects(clip)
      if (effects && clip.id) {
        effectsByClip ??= new Map()
        effectsByClip.set(clip.id, effects)
      }
    }
  }
  if (effectsByClip) {
    for (const item of [...scene.videos, ...scene.images]) {
      const effects = effectsByClip.get(item.id)
      if (effects) Object.assign(item, { effects })
    }
  }
  return scene
}
