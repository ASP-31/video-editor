declare module 'host-motion-raw' {
  import type { Scene } from '@elah/editor'
  import type { MotionProject } from './motion.ts'

  export function resolveTimeline(frame: number, project: MotionProject): Scene
}

declare module 'host-visual-shader-program' {
  export class ShaderProgram {
    static create(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): ShaderProgram
    use(gl: WebGL2RenderingContext): void
    setUniform1i(gl: WebGL2RenderingContext, name: string, value: number): void
    setUniform2f(gl: WebGL2RenderingContext, name: string, x: number, y: number): void
    setUniform4f(gl: WebGL2RenderingContext, name: string, x: number, y: number, z: number, w: number): void
  }
}
