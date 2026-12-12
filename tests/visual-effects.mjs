import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:43123'
  const decoderPath = new URL('../node_modules/mediabunny/dist/bundles/mediabunny.mjs', import.meta.url)
  const decoderSource = await readFile(decoderPath, 'utf8')
  await page.route('**/visual-effects-test-decoder.mjs', (route) => route.fulfill({
    contentType: 'application/javascript', body: decoderSource,
  }))
  let ops = []
  await page.route('**/api/v1/command', (route) => route.fulfill({ json: { planner: 'test', ops, hits: {} } }))
  await page.goto(`${base}/?debug=1`)

  const command = page.getByRole('textbox', { name: 'Agent command' })
  const stageFormat = page.getByRole('combobox', { name: 'Project aspect ratio' })
  await stageFormat.selectOption({ label: '16:9 · Landscape' })
  const fixture = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#101010'
    ctx.fillRect(0, 0, 320, 180)
    ctx.fillStyle = '#fff'
    ctx.fillRect(160, 0, 160, 90)
    ctx.fillStyle = '#3040d0'
    ctx.fillRect(160, 90, 160, 90)
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'effects-fixture.png', mimeType: 'image/png', buffer: Buffer.from(fixture, 'base64'),
  })
  await page.getByRole('button', { name: /^effects-fixture/ }).click()
  const canvas = page.locator('.stage-canvas canvas').first()
  await canvas.waitFor()

  async function snapshot() {
    return JSON.parse(await page.locator('.debug-json').textContent())
  }

  async function submit(text, operations) {
    ops = operations
    await command.fill(text)
    await command.press('Enter')
    await page.waitForFunction(() => document.querySelector('.command-input:not(:disabled)')?.value === '')
  }

  async function previewPixel(x, y) {
    const bounds = await canvas.boundingBox()
    const stage = await page.locator('.stage-canvas [style*="--elah-stage-border"]').boundingBox()
    const png = await canvas.screenshot()
    return page.evaluate(async ({ source, x, y }) => {
      const bitmap = await createImageBitmap(await fetch('data:image/png;base64,' + source).then((r) => r.blob()))
      const ctx = new OffscreenCanvas(1, 1).getContext('2d')
      ctx.drawImage(bitmap, x * bitmap.width, y * bitmap.height, 1, 1, 0, 0, 1, 1)
      bitmap.close()
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }, {
      source: png.toString('base64'),
      x: (stage.x - bounds.x + x * stage.width) / bounds.width,
      y: (stage.y - bounds.y + y * stage.height) / bounds.height,
    })
  }

  await expectPixel(() => previewPixel(0.75, 0.75), ([r, , b]) => b > r + 100, 'Original blue area')
  const clip = (await snapshot()).tracks.flatMap((track) => track.clips).find((item) => item.type === 'image')
  const clipId = clip.alias ?? clip.id
  const effect = (effects) => ({ op: 'set_effects', clip_id: clipId, effects })

  await submit('Blur this image', [{ op: 'trim', clip_id: clipId, duration_s: 0.2 }, effect({ blur: 48 })])
  await expectPixel(() => previewPixel(0.48, 0.25), ([r]) => r > 30, 'Blur spreads across the white edge')

  await submit('Remove blur and add glow', [effect({ blur: 0, glow: 1 })])
  await expectPixel(() => previewPixel(0.49, 0.25), ([r]) => r > 30, 'Glow spills around highlights')

  await submit('Make the shot black and white for the first 0.1 seconds', [{
    ...effect({ saturation: 0 }), range: { basis: 'clip', start_s: 0, end_s: 0.1 },
  }])
  const [graded, unchanged] = (await snapshot()).tracks.flatMap((track) => track.clips).filter((item) => item.type === 'image')
  assert.equal(graded.duration_s, 0.1)
  assert.equal(unchanged.start_s, 0.1)
  assert.deepEqual(graded.effects, { glow: 1, saturation: 0 })
  assert.deepEqual(unchanged.effects, { glow: 1 })
  await expectPixel(() => previewPixel(0.75, 0.75), monochrome, 'Preview color grade')

  const downloading = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const bytes = await readFile(await (await downloading).path())
  const exported = await page.evaluate(async (source) => {
    const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('/visual-effects-test-decoder.mjs')
    const data = Uint8Array.from(atob(source), (char) => char.charCodeAt(0))
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(new Blob([data], { type: 'video/mp4' })) })
    try {
      const track = await input.getPrimaryVideoTrack()
      const sink = new CanvasSink(track)
      const sample = (canvas, x, y) => {
        const ctx = canvas.getContext('2d')
        return [...ctx.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data].slice(0, 3)
      }
      const { canvas } = await sink.getCanvas(0.05)
      const grade = sample(canvas, 0.75, 0.75)
      const glow = sample(canvas, 0.49, 0.25)
      const later = await sink.getCanvas(0.15)
      return { grade, glow, afterRange: sample(later.canvas, 0.75, 0.75) }
    } finally {
      input.dispose()
    }
  }, bytes.toString('base64'))
  assert.ok(monochrome(exported.grade), `Export color grade: ${exported.grade}`)
  assert.ok(exported.glow[0] > 30, `Export highlight spill: ${exported.glow}`)
  assert.ok(exported.afterRange[2] > exported.afterRange[0] + 100, `Color after the edit range: ${exported.afterRange}`)

  await submit('Clear all visual effects', [effect(null)])
  await expectPixel(() => previewPixel(0.75, 0.75), ([r, , b]) => b > r + 100, 'Clearing effects restores the source')
  console.log('Blur, glow, timed color grade, MP4 range boundaries, and clearing effects passed.')
} finally {
  await browser.close()
}

function monochrome(rgb) {
  return Math.max(...rgb) - Math.min(...rgb) < 8 && rgb[0] > 35
}

async function expectPixel(sample, matches, message) {
  let actual
  for (let attempt = 0; attempt < 30; attempt += 1) {
    actual = await sample()
    if (matches(actual)) return
  }
  assert.fail(`${message}: ${actual}`)
}
