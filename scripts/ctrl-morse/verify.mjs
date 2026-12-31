import { readFileSync } from 'node:fs'

const morse = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  0: '-----',
  1: '.----',
  2: '..---',
  3: '...--',
  4: '....-',
  5: '.....',
  6: '-....',
  7: '--...',
  8: '---..',
  9: '----.',
}

const capitalsAndDigits = { dot: 136, minLength: 272, minWeight: 85, maxGuide: 50 }
const lowercase = { dot: 110, minLength: 220, minWeight: 66, maxGuide: 44 }

function cross([x, y], [u, v], [a, b]) {
  return (u - x) * (b - y) - (v - y) * (a - x)
}

function between(a, b, p) {
  return p.every((v, i) => Math.min(a[i], b[i]) <= v && v <= Math.max(a[i], b[i]))
}

function intersects([a, b], [c, d]) {
  const ac = cross(a, b, c)
  const ad = cross(a, b, d)
  const ca = cross(c, d, a)
  const cb = cross(c, d, b)
  return (
    (ac * ad < 0 && ca * cb < 0) ||
    (ac === 0 && between(a, b, c)) ||
    (ad === 0 && between(a, b, d)) ||
    (ca === 0 && between(c, d, a)) ||
    (cb === 0 && between(c, d, b))
  )
}

function checkContour(points, bounds, label, role, limits) {
  if (!Array.isArray(points) || points.length < 3) throw Error(`${label} needs at least 3 vertices`)
  const seen = new Set()
  for (const [i, p] of points.entries()) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isSafeInteger))
      throw Error(`${label} vertex ${i + 1} must be an integer pair`)
    if (!between([0, 0], bounds, p)) throw Error(`${label} vertex [${p}] out of bounds`)
    if (seen.has(String(p))) throw Error(`${label} duplicate vertex [${p}]`)
    seen.add(String(p))
  }
  const edges = points.map((p, i) => [p, points[(i + 1) % points.length]])
  for (const [i, [a, b]] of edges.entries()) {
    const prev = points.at(i - 1)
    if (cross(prev, a, b) === 0 && !between(prev, b, a))
      throw Error(`${label} backtracks at vertex ${i + 1}`)
    for (let j = i + 2; j < edges.length; j++) {
      if (i === 0 && j === edges.length - 1) continue
      if (intersects(edges[i], edges[j]))
        throw Error(`${label} self-intersection at edges ${i + 1} and ${j + 1}`)
    }
  }
  // The area/perimeter ratio separates the thin supports from either signal
  // shape, including slanted bars. A square scores half its side length.
  const twiceArea = Math.abs(edges.reduce((sum, [[x, y], [u, v]]) => sum + x * v - u * y, 0))
  const lengths = edges.map(([[x, y], [u, v]]) => Math.hypot(u - x, v - y))
  const perimeter = lengths.reduce((sum, length) => sum + length, 0)
  const weight = twiceArea / perimeter
  if (!role && weight > limits.maxGuide)
    throw Error(`${label} guide is heavy enough to read as a signal`)
  if (role === '-') {
    if (edges.length !== 4 || Math.max(...lengths) < limits.minLength || weight < limits.minWeight)
      throw Error(`${label} dash is too short or too thin`)
  }
  if (role === '.') {
    const { dot } = limits
    const isSide = ([[x, y], [u, v]]) =>
      (x === u && Math.abs(y - v) === dot) || (y === v && Math.abs(x - u) === dot)
    if (edges.length !== 4 || !edges.every(isSide))
      throw Error(`${label} dot must be an axis-aligned ${dot}×${dot} square`)
  }
  return edges
}

// Between consecutive vertex heights every boundary is linear. Compare its
// x positions at both ends of the strip to catch even very narrow crossings.
const order = ([a, b], [c, d]) => a - c || b - d
const before = ([a, b], [c, d]) => a <= c && b <= d

function checkSpans(group, top, bottom) {
  const result = []
  for (const [index, edges] of group.entries()) {
    const cuts = []
    for (const [[x, a], [u, b]] of edges) {
      if (Math.min(a, b) > top || Math.max(a, b) < bottom) continue
      const at = (y) => (x * (b - y) + u * (y - a)) / (b - a)
      cuts.push([at(top), at(bottom)])
    }
    cuts.sort(order)
    for (let i = 0; i < cuts.length; i += 2)
      result.push({ left: cuts[i], right: cuts[i + 1], id: index + 1 })
  }
  result.sort((p, q) => order(p.left, q.left))
  for (let i = 1; i < result.length; i++) {
    const prev = result[i - 1]
    const next = result[i]
    if (!before(prev.right, next.left)) throw Error(`contours ${prev.id} and ${next.id} overlap`)
  }
}

function checkGlyph(glyph, letter) {
  if (!glyph) throw Error('missing glyph')
  const code = morse[letter.toUpperCase()]
  const limits = letter === letter.toUpperCase() ? capitalsAndDigits : lowercase
  const bottom = 'gjpqy'.includes(letter) ? 880 : 700
  const { advance, contours, roles, signals } = glyph
  if (!Number.isSafeInteger(advance) || advance <= 0) throw Error('invalid advance')
  if (!Array.isArray(contours) || !contours.length) throw Error('missing contours')
  if (
    !Array.isArray(roles) ||
    !Array.isArray(signals) ||
    roles.length !== signals.length ||
    !roles.every((role) => role === '.' || role === '-')
  )
    throw Error('expected one dot or dash role per signal')
  const actual = roles.join('')
  if (actual !== code) throw Error(`expected ${code}, got ${actual || '(empty)'}`)
  if (JSON.stringify(contours.slice(0, roles.length)) !== JSON.stringify(signals))
    throw Error('expected separate signal contours in transmission order')
  const edges = contours.map((p, i) =>
    checkContour(p, [advance, bottom], `contour ${i + 1}`, roles[i], limits),
  )
  const levels = [...new Set(contours.flat().map(([, y]) => y))].sort((a, b) => a - b)
  if (bottom === 880 && levels.at(-1) !== bottom) throw Error('descender must reach y=880')
  for (let i = 1; i < levels.length; i++) checkSpans(edges, levels[i - 1], levels[i])
  for (let i = 0; i < roles.length; i++) {
    for (let j = i + 1; j < roles.length; j++) {
      if (edges[i].some((a) => edges[j].some((b) => intersects(a, b))))
        throw Error(`signals ${i + 1} and ${j + 1} touch`)
    }
  }
  // Compare outlines independently of vertex order, winding and advance width.
  return edges
    .flat()
    .map(([a, b]) => [a, b].sort().join(':'))
    .sort()
    .join('|')
}

try {
  if (process.argv.length !== 3)
    throw Error('Usage: node scripts/ctrl-morse/verify.mjs glyphs.json')
  const data = JSON.parse(readFileSync(process.argv[2], 'utf8'))
  if (data?.family !== 'CTRL Morse' || !data.glyphs) throw Error('Expected CTRL Morse glyphs')
  const capitals = new Map()
  for (const letter of [...Object.keys(morse), ...'abcdefghijklmnopqrstuvwxyz']) {
    try {
      const outline = checkGlyph(data.glyphs[letter], letter)
      if (/[A-Z]/.test(letter)) capitals.set(outline, letter)
      if (/[a-z]/.test(letter) && capitals.has(outline))
        throw Error(`duplicates the outline of ${capitals.get(outline)}`)
    } catch (error) {
      console.error(`${letter}: ${error.message}`)
      process.exitCode = 1
    }
  }
  if (!process.exitCode) console.log('Verified CTRL Morse A–Z, a–z and 0–9')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
