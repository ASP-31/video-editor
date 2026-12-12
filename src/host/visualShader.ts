import type { VisualEffects } from './visualEffects.ts'

interface UniformProgram {
  setUniform4f(gl: WebGL2RenderingContext, name: string, x: number, y: number, z: number, w: number): void
  setUniform2f(gl: WebGL2RenderingContext, name: string, x: number, y: number): void
}

export function setVisualUniforms(program: UniformProgram, gl: WebGL2RenderingContext, effects?: VisualEffects): void {
  program.setUniform4f(gl, 'uMediaEffects', effects?.blur ?? 0, effects?.glow ?? 0, effects?.brightness ?? 1, effects?.contrast ?? 1)
  program.setUniform2f(gl, 'uColorGrade', effects?.saturation ?? 1, effects?.warmth ?? 0)
}

// Both renderers work in texture coordinates. Radius is relative to a 720px short edge.
export const mediaEffectsShader = `
uniform vec4 uMediaEffects;
uniform vec2 uColorGrade;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec4 effectTap(vec2 uv, bool highlights) {
  vec4 texel = texture(uTexture, uv);
  if (!highlights) return texel;
  float light = dot(texel.rgb, LUMA) / max(texel.a, 0.001);
  return texel * smoothstep(0.35, 0.8, light);
}

vec4 soften(vec2 uv, vec2 stepSize, bool highlights) {
  vec2 x = vec2(stepSize.x, 0.0);
  vec2 y = vec2(0.0, stepSize.y);
  vec4 samples = effectTap(uv, highlights) * 0.20;
  samples += (effectTap(uv + x, highlights) + effectTap(uv - x, highlights)
            + effectTap(uv + y, highlights) + effectTap(uv - y, highlights)) * 0.12;
  samples += (effectTap(uv + x + y, highlights) + effectTap(uv + x - y, highlights)
            + effectTap(uv - x + y, highlights) + effectTap(uv - x - y, highlights)) * 0.06;
  samples += (effectTap(uv + 2.0 * x, highlights) + effectTap(uv - 2.0 * x, highlights)
            + effectTap(uv + 2.0 * y, highlights) + effectTap(uv - 2.0 * y, highlights)) * 0.02;
  return samples;
}

vec4 sampleVisualEffects(vec2 uv) {
  float blur = uMediaEffects.x;
  float glow = uMediaEffects.y;
  vec4 texel = texture(uTexture, uv);
  if (blur > 0.0 || glow > 0.0) {
    vec2 size = vec2(textureSize(uTexture, 0));
    vec2 pixel = min(size.x, size.y) / (720.0 * size);
    if (blur > 0.0) texel = soften(uv, pixel * blur * 0.5, false);
    if (glow > 0.0) {
      vec3 spill = soften(uv, pixel * (8.0 + 12.0 * glow), true).rgb;
      texel.rgb += spill * glow * texel.a;
    }
  }
  float brightness = uMediaEffects.z;
  float contrast = uMediaEffects.w;
  float saturation = uColorGrade.x;
  float warmth = uColorGrade.y;
  if (brightness != 1.0 || contrast != 1.0 || saturation != 1.0 || warmth != 0.0 || glow > 0.0) {
    vec3 color = texel.rgb / max(texel.a, 0.001);
    color *= brightness;
    color = (color - 0.5) * contrast + 0.5;
    color = mix(vec3(dot(color, LUMA)), color, saturation);
    color *= vec3(1.0 + 0.28 * warmth, 1.0 + 0.06 * warmth, 1.0 - 0.28 * warmth);
    texel.rgb = clamp(color, 0.0, 1.0) * texel.a;
  }
  return texel;
}
`

export function visualFragmentShader(source: string): string {
  const texel = 'vec4 texel = texture(uTexture, vTexCoord);'
  if (!source.includes(texel) || !source.includes('void main() {')) {
    throw new Error('The Elah media shader has changed and needs an updated effects hook.')
  }
  return source
    .replace('precision mediump float;', 'precision highp float;')
    .replace('void main() {', `${mediaEffectsShader}\nvoid main() {`)
    .replace(texel, 'vec4 texel = sampleVisualEffects(vTexCoord);')
}
