import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { glyphs } from './letters.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
process.chdir(root)
const out = 'output/ctrl-morse'
const dir = 'scripts/ctrl-morse'
const python = process.env.PYTHON || 'python3'
const run = (bin, ...args) => execFileSync(bin, args, { stdio: 'inherit' })
mkdirSync(out + '/svg/lowercase', { recursive: true })
writeFileSync(out + '/glyphs.json', JSON.stringify({ family: 'CTRL Morse', glyphs }) + '\n')
run(process.execPath, dir + '/verify.mjs', out + '/glyphs.json')
run(python, dir + '/compile.py', out + '/glyphs.json', out)
run(python, dir + '/check_font.py', out)
copyFileSync(dir + '/README.md', out + '/README.md')

const read = (name) => readFileSync(out + '/' + name).toString('base64')
const logo = readFileSync(dir + '/mark.svg', 'utf8').trim()
const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const lower = upper.toLowerCase()
const digits = '0123456789'
const alphabet = Array.from(upper + lower + digits)
const path = (contour) => 'M' + contour.map((pair) => pair.join(' ')).join('L') + 'Z'
const svg = (width, height, content) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  width +
  '" height="' +
  height +
  '" viewBox="0 0 ' +
  width +
  ' ' +
  height +
  '">' +
  content +
  '</svg>'
function draw(letter, x, y, scale = 1, ink = '#111111') {
  const { contours, roles } = glyphs[letter]
  return (
    `<g transform="translate(${x} ${y}) scale(${scale})" fill="${ink}">` +
    contours.map((p, i) => `<path data-role="${roles[i] ?? 'guide'}" d="${path(p)}"/>`).join('') +
    '</g>'
  )
}
const dark = (letter, x, y, scale) => draw(letter, x, y, scale, '#f6f6f6')
for (const letter of alphabet) {
  // Keep a.svg and A.svg distinct even on case-insensitive file systems.
  const folder = lower.includes(letter) ? 'svg/lowercase' : 'svg'
  const height = Math.max(700, ...glyphs[letter].contours.flat().map(([, y]) => y))
  writeFileSync(
    `${out}/${folder}/${letter}.svg`,
    svg(glyphs[letter].advance, height, draw(letter, 0, 0)),
  )
}
function line(text, x, y, width) {
  const advance = [...text].reduce((v, letter) => v + (glyphs[letter]?.advance ?? 350), 0)
  const scale = width / advance
  let result = ''
  for (const letter of text) {
    if (glyphs[letter]) result += dark(letter, x, y, scale)
    x += (glyphs[letter]?.advance ?? 350) * scale
  }
  return result
}
// Keep the baseline identical across pairs in the vector sheet.
const rows = [upper.slice(0, 13), lower.slice(0, 13), upper.slice(13), lower.slice(13), digits]
const glyphSheet = rows
  .map((row, i) =>
    Array.from(row, (letter, j) =>
      draw(
        letter,
        (13 - row.length) * 87 + 87 + 174 * j - glyphs[letter].advance * 0.095,
        20 + i * 200,
        0.19,
      ),
    ).join(''),
  )
  .join('')
const sheet = 'CTRL-Morse-Glyphs.svg'
writeFileSync(out + '/' + sheet, svg(2262, 1000, glyphSheet))
const specimen = readFileSync(dir + '/specimen.html', 'utf8')
  .replaceAll('__WOFF__', read('CTRL-Morse-Regular.woff2'))
  .replace('__TTF__', read('CTRL-Morse-Regular.ttf'))
  .replace('__ALPHABET__', read(sheet))
  .replace('__GLYPHS__', JSON.stringify(glyphs))
  .replace('__LOGO__', logo)
writeFileSync(out + '/index.html', specimen)

// Poster uses the same geometry as the fonts, without any system type.
const posterPage = (width, height) =>
  '<rect width="' + width + '" height="' + height + '" fill="#101010"/>'
const divider = (y) => '<rect x="56" y="' + y + '" width="1288" height="1" fill="#444444"/>'
function symbols(letter, center, y) {
  const roles = glyphs[letter].roles
  const size = 6
  const gap = 4
  const lengths = roles.map((role) => (role === '.' ? size : size * 3))
  let x = center - lengths.reduce((width, w) => width + w + gap, -gap) / 2
  return lengths
    .map((w) => {
      const mark = `<rect x="${x}" y="${y}" width="${w}" height="${size}" fill="#f6f6f6"/>`
      x += w + gap
      return mark
    })
    .join('')
}

function proofRow(row, y, span, scale, withCodes = false) {
  return Array.from(row, (letter, j) => {
    const center = 700 + (j - (row.length - 1) / 2) * span
    return (
      dark(letter, center - (glyphs[letter].advance * scale) / 2, y, scale) +
      (withCodes ? symbols(letter, center, y + scale * 880 + 18) : '')
    )
  }).join('')
}

const pages = {
  'CTRL-Morse': svg(
    1400,
    1200,
    posterPage(1400, 1200) +
      line('Ctrl Morse', 46, 48, 1308) +
      divider(264) +
      proofRow(rows[0], 314, 100, 0.115) +
      proofRow(rows[1], 418, 100, 0.115, true) +
      divider(588) +
      proofRow(rows[2], 639, 100, 0.115) +
      proofRow(rows[3], 743, 100, 0.115, true) +
      divider(913) +
      proofRow(digits, 972, 130, 0.145, true),
  ),
  'CTRL-Morse-Lowercase': svg(
    1400,
    948,
    posterPage(1400, 948) +
      line('Ctrl Works', 48, 44, 1304) +
      divider(258) +
      proofRow(lower.slice(0, 9), 290, 144, 0.164, true) +
      proofRow(lower.slice(9, 18), 512, 144, 0.164, true) +
      proofRow(lower.slice(18), 734, 144, 0.164, true),
  ),
}
for (const [name, proof] of Object.entries(pages)) {
  writeFileSync(`${out}/${name}.svg`, proof)
  await sharp(Buffer.from(proof)).png().toFile(`${out}/${name}.png`)
}
