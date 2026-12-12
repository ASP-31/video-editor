import path from 'node:path'
import { normalizePath, type Plugin } from 'vite'

// Keep Elah's decoders and compositor. Install the media shader in the two preview layers
// and process each export source before Elah applies its existing crop and transform.
export function visualEffectsPlugin(root: string): Plugin {
  const core = normalizePath(path.join(root, 'node_modules/@elah/core/dist'))
  const modules: Record<string, string> = {
    'host-visual-shader': normalizePath(path.join(root, 'src/host/visualShader.ts')),
    'host-export-visual-effects': normalizePath(path.join(root, 'src/host/exportVisualEffects.ts')),
    'host-visual-shader-program': `${core}/renderer/gpu/ShaderProgram.js`,
  }

  return {
    name: 'frame-flow-visual-effects',
    enforce: 'pre',
    resolveId(source) {
      if (Object.hasOwn(modules, source)) return modules[source]
      return null
    },
    transform(source, id) {
      const file = normalizePath(id.split('?')[0])
      if (file === `${core}/renderer/gpu/layers/VideoLayer.js` || file === `${core}/renderer/gpu/layers/ImageLayer.js`) {
        let code = `import { visualFragmentShader, setVisualUniforms } from 'host-visual-shader';\n${source}`
        code = replaceRequired(code, 'ShaderProgram.create(gl, QUAD_VERT_SRC, QUAD_FRAG_SRC)',
          'ShaderProgram.create(gl, QUAD_VERT_SRC, visualFragmentShader(QUAD_FRAG_SRC))', file)
        const draw = file.endsWith('/VideoLayer.js') ? 'ctx.gl.drawArrays(ctx.gl.TRIANGLE_STRIP, 0, 4);' : 'gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);'
        return replaceRequired(code, draw, `setVisualUniforms(this._program, ctx.gl, item.effects);\n        ${draw}`, file)
      }
      if (file === `${core}/export/ExportWorker.js`) {
        let code = `import { effectSource } from 'host-export-visual-effects';\n${source}`
        code = replaceRequired(code, 'drawMedia(ctx, wrapped.canvas, entry.item.transform',
          'drawMedia(ctx, effectSource(wrapped.canvas, entry.item.effects), entry.item.transform', file)
        code = replaceRequired(code, 'drawMedia(ctx, bitmap, entry.item.transform',
          'drawMedia(ctx, effectSource(bitmap, entry.item.effects), entry.item.transform', file)
        code = replaceRequired(code, 'createImageBitmap(wrapped.canvas)',
          'createImageBitmap(effectSource(wrapped.canvas, fromVideo.effects))', file)
        return replaceRequired(code, 'transitionSnapshots.set(tr.id, { source: bmp, owned: false });',
          `{
                    const graded = effectSource(bmp, fromImage.effects);
                    const owned = graded !== bmp;
                    transitionSnapshots.set(tr.id, { source: owned ? await createImageBitmap(graded) : bmp, owned });
                }`, file)
      }
      return null
    },
  }
}

function replaceRequired(code: string, before: string, after: string, file: string): string {
  const pieces = code.split(before)
  if (pieces.length !== 2) throw new Error(`Could not install visual effects in ${file}. Expected one occurrence of ${before}`)
  return pieces.join(after)
}
