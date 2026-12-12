import { ShaderProgram } from 'host-visual-shader-program'
import type { VisualEffects } from './visualEffects.ts'
import { mediaEffectsShader, setVisualUniforms } from './visualShader.ts'

const vertexSource = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(float(gl_VertexID / 2), float(gl_VertexID % 2));
  gl_Position = vec4(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
}`

const fragmentSource = `#version 300 es
precision highp float;
uniform sampler2D uTexture;
in vec2 uv;
out vec4 color;
${mediaEffectsShader}
void main() {
  color = sampleVisualEffects(uv);
}`

type MediaSource = ImageBitmap | OffscreenCanvas | HTMLCanvasElement

class ExportVisualRenderer {
  private readonly canvas = new OffscreenCanvas(1, 1)
  private readonly gl: WebGL2RenderingContext
  private readonly program: ShaderProgram
  private readonly texture: WebGLTexture

  constructor() {
    const gl = this.canvas.getContext('webgl2')
    if (!gl) throw new Error('WebGL 2 is required to export clips with visual effects.')
    this.gl = gl
    this.program = ShaderProgram.create(gl, vertexSource, fragmentSource)
    const texture = gl.createTexture()
    if (!texture) throw new Error('Could not allocate a texture for visual effects export.')
    this.texture = texture
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    this.program.use(gl)
    this.program.setUniform1i(gl, 'uTexture', 0)
  }

  render(source: MediaSource, effects: VisualEffects): OffscreenCanvas {
    const { canvas, gl, program, texture } = this
    if (gl.isContextLost()) throw new Error('WebGL context lost during visual effects export.')
    if (canvas.width !== source.width || canvas.height !== source.height) {
      canvas.width = source.width
      canvas.height = source.height
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    setVisualUniforms(program, gl, effects)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    return canvas
  }
}

// The export worker is dedicated to one export. Each draw consumes this canvas immediately.
let renderer: ExportVisualRenderer | undefined

export function effectSource(source: MediaSource, effects?: VisualEffects): MediaSource {
  if (!effects) return source
  renderer ??= new ExportVisualRenderer()
  return renderer.render(source, effects)
}
