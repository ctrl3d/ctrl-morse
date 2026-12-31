import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { glyphs } from './letters.mjs'

const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: 'ko-KR' })
  page.on('pageerror', (error) => errors.push(error.message))
  const proof = new URL('../../output/ctrl-morse/', import.meta.url)
  const url = process.env.SPECIMEN_URL || new URL('index.html', proof).href
  await page.goto(url)
  const word = page.locator('#word')
  const value = async (selector) => page.locator(selector).textContent()
  async function checkWord() {
    const family = 'CTRL Morse'
    const loaded = await word.evaluate(async (input, family) => {
      const faces = await document.fonts.load('40px "' + family + '"', input.value)
      const primary = getComputedStyle(input).fontFamily.split(',')[0].replace(/["']/g, '').trim()
      return primary === family && faces.some((face) => face.status === 'loaded')
    }, family)
    assert(loaded, family + ' must be loaded and selected')
    const pixels = await sharp(await word.screenshot({ caret: 'hide' }))
      .removeAlpha()
      .raw()
      .toBuffer()
    let min = 255,
      max = 0
    for (let i = 0; i < pixels.length; i += 3) {
      const r = pixels[i]
      assert(r === pixels[i + 1] && r === pixels[i + 2], 'Unexpected non-neutral text')
      min = Math.min(min, r)
      max = Math.max(max, r)
    }
    assert(max - min > 180, 'Expected contrasting ink')
  }
  await checkWord()
  await page.screenshot({ path: 'output/ctrl-morse/desktop.png', fullPage: true })
  async function layout() {
    const overflow = await page.evaluate(() => {
      const word = document.querySelector('#word')
      return [
        document.documentElement.scrollWidth - innerWidth,
        document.querySelector('.controls').scrollWidth -
          document.querySelector('.controls').clientWidth,
        document.querySelector('.tools').scrollWidth - document.querySelector('.tools').clientWidth,
        word.scrollWidth - word.clientWidth,
      ]
    })
    assert(
      overflow.every((x) => x <= 1),
      JSON.stringify(overflow),
    )
  }
  await layout()
  assert.equal(await page.locator('.cell').count(), 62)
  assert.equal(await word.inputValue(), 'Ctrl Works')
  assert.equal(await word.evaluate((input) => getComputedStyle(input).textTransform), 'none')
  async function setCase(mode) {
    const toggle = page.locator('[data-case="' + mode + '"]')
    if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
    assert.equal(await page.locator('.cell:visible').count(), 36)
    assert.equal(await page.locator('.digit:visible').count(), 10)
  }
  assert.equal(await value('#current'), 'g')
  await setCase('upper')
  assert.equal(await value('#current'), 'G')
  await setCase('lower')
  assert.equal(await value('#current'), 'g')
  for (const [letter, glyph] of Object.entries(glyphs)) {
    if (/[a-z]/i.test(letter)) await setCase(letter === letter.toLowerCase() ? 'lower' : 'upper')
    await page.locator('[data-letter="' + letter + '"]').click()
    assert.equal(await value('#current'), letter)
    const durations = { E: 1, T: 3, Q: 13, O: 11, M: 7, C: 11, 0: 19, 5: 9, 1: 17 }
    const duration = durations[letter.toUpperCase()]
    if (duration) assert.equal(await value('#duration'), duration + '단위')
    assert.equal(
      await page.locator('#drawing path.guide').count(),
      glyph.contours.length - glyph.signals.length,
    )
    assert.equal(await page.locator('#drawing path:not(.guide)').count(), glyph.signals.length)
    assert.equal(await page.locator('.signal').count(), glyph.signals.length)
    const roles = await page
      .locator('.signal i')
      .evaluateAll((nodes) => nodes.map((node) => (node.classList.contains('dot') ? '.' : '-')))
    assert.deepEqual(roles, glyph.roles)
  }
  for (const [mode, first] of [
    ['lower', 'a'],
    ['upper', 'A'],
  ]) {
    await setCase(mode)
    await page.locator('[data-letter="9"]').click()
    await page.keyboard.press('ArrowRight')
    assert.equal(await value('#current'), first)
  }
  await page.locator('[data-letter="C"]').click()
  const shapes = new Set()
  for (const plane of ['flat', 'top', 'left', 'right']) {
    await page.locator('[data-plane="' + plane + '"]').click()
    shapes.add(await page.locator('#drawing').innerHTML())
  }
  assert.equal(shapes.size, 4)
  await page.locator('.signal').nth(1).click()
  assert.equal(await page.locator('#drawing .lit').count(), 1)
  await page.locator('#play').click()
  await page.waitForFunction(() => document.querySelector('#play span').textContent === '순서 보기')
  assert.equal(await page.locator('#drawing .lit').count(), 0)
  // Check the actual synthesized waveform. The silent output of an offline
  // context permits testing the complete sequence without playing it aloud.
  const timings = await page.evaluate(() =>
    [upper, lower].map((text) =>
      sequence(text).map(({ index, stroke, start, end }) => [index, stroke, start, end]),
    ),
  )
  assert.deepEqual(timings[0], timings[1])
  const result = await page.evaluate(async () => {
    const events = sequence('eT  5')
    const sampleRate = 24000
    const step = 0.14
    const ctx = new OfflineAudioContext(1, Math.round(sampleRate * step * 24), sampleRate)
    schedule(ctx, events, 0, step)
    const pcm = (await ctx.startRendering()).getChannelData(0)
    return Array.from({ length: 24 }, (_, i) => {
      const at = Math.round((i + 0.4) * sampleRate * step)
      return pcm.slice(at, at + 128).some((x) => Math.abs(x) > 0.05) ? '1' : '0'
    }).join('')
  })
  assert.equal(result, '100011100000001010101010')
  await page.locator('[data-letter="0"]').click()
  await page.locator('#listen').click()
  await page.locator('#drawing .lit').first().waitFor()
  assert.equal(await page.locator('#listen').getAttribute('aria-pressed'), 'true')
  await page.locator('#listen').click()
  assert.equal(await page.locator('#listen').getAttribute('aria-pressed'), 'false')
  await word.fill('abc')
  assert(await page.locator('#listen-word').isEnabled())
  await word.fill('Ee 5')
  await page.locator('#listen-word').click()
  await page.waitForFunction(
    () =>
      document.querySelector('#current').textContent === 'e' &&
      !document.querySelector('#cursor').hidden,
  )
  assert.equal(await page.locator('[data-case="lower"]').getAttribute('aria-pressed'), 'true')
  await page.waitForFunction(
    () =>
      document.querySelector('#current').textContent === '5' &&
      !document.querySelector('#cursor').hidden,
  )
  await page.waitForFunction(
    () => document.querySelector('#listen-word').getAttribute('aria-pressed') === 'false',
  )
  assert.equal(await page.locator('#cursor').isVisible(), false)
  await word.fill('')
  assert(await page.locator('#listen-word').isDisabled())
  await setCase('upper')
  await page.locator('[data-letter="C"]').click()
  await page.locator('#edit').click()
  const sample = 'Square gjpqy 2026'
  await page.keyboard.type(sample)
  assert.equal(await word.inputValue(), sample)
  await page.locator('#tracking').press('End')
  await layout()
  async function downloadFile(selector, file) {
    const download = page.waitForEvent('download')
    await page.locator(selector).click()
    const result = await download
    assert.equal(result.suggestedFilename(), file)
    const data = readFileSync(await result.path())
    if (selector === '#export') return data.toString()
    assert.deepEqual(data, readFileSync(new URL(file, proof)))
  }
  async function checkExport() {
    const svg = await downloadFile('#export', 'CTRL-Morse-Square-gjpqy-2026.svg')
    assert.match(svg, /viewBox="0 0 \d+ 880"/)
    const paths = await page.evaluate((svg) => {
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
      return Array.from(doc.querySelectorAll('path'), (path) => ({
        d: path.getAttribute('d'),
        fill: path.getAttribute('fill')?.toLowerCase(),
      }))
    }, svg)
    assert.equal(paths.length, 1)
    let x = 0
    let expected = ''
    for (const letter of sample) {
      for (const contour of glyphs[letter]?.contours ?? []) {
        expected += 'M' + contour.map(([u, v]) => [u + x, v].join(' ')).join('L') + 'Z'
      }
      x += (glyphs[letter]?.advance ?? 350) + 180
    }
    assert.equal(paths[0].d, expected)
    assert.equal(paths[0].fill, 'currentcolor')
  }
  await downloadFile('.downloads a:first-child', 'CTRL-Morse-Regular.ttf')
  await downloadFile('.downloads a:last-child', 'CTRL-Morse-Regular.woff2')
  await downloadFile('#alphabet', 'CTRL-Morse-Glyphs.svg')
  await checkExport()
  await page.locator('#theme').click()
  await checkWord()
  await checkExport()
  await page.locator('#reset').click()
  assert.equal(await word.inputValue(), 'Ctrl Works')
  await setCase('lower')
  await page.locator('[data-letter="g"]').click()
  await page.locator('[data-plane="top"]').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: 'output/ctrl-morse/phone.png', fullPage: true })
  for (const width of [320, 360, 390, 600, 690, 760, 769, 830, 920, 1000, 1100, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await word.fill('Ww gypqj 0123456789')
    await page.locator('[data-letter="0"]').click()
    await layout()
    await word.fill('g')
    await layout()
  }
  assert.deepEqual(errors, [])
  console.log(
    '62 glyphs, mixed case, sound timing, playback controls, signal inspection & sequence, 4 projections, monochrome in both themes, downloads and 12 widths verified',
  )
} finally {
  await browser.close()
}
