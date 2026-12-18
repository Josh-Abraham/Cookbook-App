// Run with `npm run fixtures:generate`. Renders the four real recipes in src/importing/fixtures into varied PDF layouts with Electron's printToPDF, and into photo and scan images with @napi-rs/canvas.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import { app, BrowserWindow } from 'electron'

const fixtures = dirname(fileURLToPath(import.meta.url))
const pdfDirectory = join(fixtures, 'pdf')
const imageDirectory = join(fixtures, 'images')

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1] ?? '')
}

function recipeNodesOf(value) {
  if (Array.isArray(value)) return value.flatMap(recipeNodesOf)
  if (typeof value !== 'object' || value === null) return []
  const type = value['@type']
  const own = type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe')) ? [value] : []
  return [...own, ...recipeNodesOf(value['@graph'])]
}

function stepTexts(value) {
  if (typeof value === 'string') return value.split(/\r?\n/)
  if (Array.isArray(value)) return value.flatMap(stepTexts)
  if (typeof value !== 'object' || value === null) return []
  if (value.itemListElement !== undefined) return stepTexts(value.itemListElement)
  return typeof value.text === 'string' ? [value.text] : []
}

function plain(text) {
  return String(text).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
}

function minutesText(iso) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?$/i.exec(String(iso ?? ''))
  if (match === null) return ''
  const hours = Number(match[1] ?? 0)
  const minutes = Number(match[2] ?? 0)
  return [hours > 0 ? `${hours} hr` : '', minutes > 0 ? `${minutes} min` : ''].filter(Boolean).join(' ')
}

function readRecipe(blocks) {
  const node = blocks.flatMap((block) => recipeNodesOf(JSON.parse(block)))[0]
  const yieldValue = Array.isArray(node.recipeYield) ? node.recipeYield[0] : node.recipeYield
  return {
    title: plain(node.name),
    yield: plain(yieldValue ?? ''),
    total: minutesText(node.totalTime),
    prep: minutesText(node.prepTime),
    cook: minutesText(node.cookTime),
    ingredients: (node.recipeIngredient ?? []).map(plain).filter(Boolean),
    steps: stepTexts(node.recipeInstructions).map(plain).filter(Boolean),
  }
}

const recipes = {
  tineats: readRecipe(jsonLdBlocks(readFileSync(join(fixtures, 'recipetineats.html'), 'utf8'))),
  baker: readRecipe(jsonLdBlocks(readFileSync(join(fixtures, 'minimalistbaker.html'), 'utf8'))),
  taste: readRecipe(jsonLdBlocks(readFileSync(join(fixtures, 'tasteofhome.html'), 'utf8'))),
  canadian: readRecipe(JSON.parse(readFileSync(join(fixtures, 'clipboard-canadianliving.json'), 'utf8'))),
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const list = (tag, rows) => `<${tag}>${rows.map((row) => `<li>${escape(row)}</li>`).join('')}</${tag}>`
const page = (body, style = '') =>
  `<!doctype html><meta charset="utf-8"><style>body{font:12pt Helvetica,Arial,sans-serif;line-height:1.4;margin:0}h1{font-size:24pt}h2{font-size:16pt;margin:18pt 0 6pt}li{margin:2pt 0}${style}</style>${body}`

function metaLines(recipe) {
  return [recipe.yield && `Serves: ${recipe.yield}`, recipe.total && `Total time: ${recipe.total}`].filter(Boolean).map((line) => `<div>${escape(line)}</div>`).join('')
}

function singleColumn(recipe) {
  return page(
    `<h1>${escape(recipe.title)}</h1>${metaLines(recipe)}<h2>Ingredients</h2>${list('ul', recipe.ingredients)}<h2>Instructions</h2>${list('ol', recipe.steps)}`,
  )
}

function twoColumns(recipe) {
  return page(
    `<h1>${escape(recipe.title)}</h1>${metaLines(recipe)}<div class="columns"><div><h2>Ingredients</h2>${list('ul', recipe.ingredients)}</div><div><h2>Method</h2>${list('ol', recipe.steps)}</div></div>`,
    '.columns{display:flex;gap:56px;margin-top:12pt}.columns>div{flex:1;min-width:0}',
  )
}

function noHeadings(recipe) {
  const ingredients = recipe.ingredients.map((row) => `<div>${escape(row)}</div>`).join('')
  const steps = recipe.steps.map((row, index) => `<p>${index + 1}. ${escape(row)}</p>`).join('')
  return page(`<h1>${escape(recipe.title)}</h1>${ingredients}<div style="height:12pt"></div>${steps}`)
}

const SITE_ADDRESS = 'https://www.example.com/recipes/pea-soup'

function websitePrint(recipe) {
  const filler = '<p>This is a family favourite that is easy to make ahead and freezes well. Read on for all the tips and tricks.</p>'.repeat(14)
  return `<!doctype html><title>${escape(recipe.title)}</title>${page(
    `<h1>${escape(recipe.title)}</h1>${filler}<div>Print Recipe</div>${metaLines(recipe)}<h2>Ingredients</h2>${list('ul', recipe.ingredients)}<h2>Instructions</h2>${list('ol', recipe.steps)}`,
  )}`
}

const PRINT_HEADER = '<div style="font-size:9px;width:100%;padding:0 0.4in;display:flex;justify-content:space-between"><span class="date"></span><span class="title"></span></div>'
const PRINT_FOOTER = `<div style="font-size:9px;width:100%;padding:0 0.4in;display:flex;justify-content:space-between"><span>${SITE_ADDRESS}</span><span><span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`

function thirtyOnePages(recipe) {
  const one = `<section style="page-break-after:always"><h1>${escape(recipe.title)}</h1><h2>Ingredients</h2>${list('ul', recipe.ingredients)}</section>`
  return page(one.repeat(31))
}

async function render(window, html, options = {}) {
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  return window.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, ...options })
}

const IMAGE_FONT = 'Helvetica, Arial, sans-serif'

function wrapped(context, text, maxWidth) {
  const lines = []
  let line = ''
  for (const word of text.split(' ')) {
    const candidate = line === '' ? word : `${line} ${word}`
    if (line !== '' && context.measureText(candidate).width > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = candidate
    }
  }
  return [...lines, line]
}

function recipeTextLines(recipe) {
  return [
    { text: recipe.title, bold: true, scale: 1.5 },
    ...[recipe.yield && `Serves: ${recipe.yield}`, recipe.total && `Total time: ${recipe.total}`].filter(Boolean).map((text) => ({ text })),
    { text: '' },
    { text: 'Ingredients', bold: true, scale: 1.2 },
    ...recipe.ingredients.slice(0, 8).map((text) => ({ text })),
    { text: '' },
    { text: 'Instructions', bold: true, scale: 1.2 },
    ...recipe.steps.slice(0, 2).map((text, index) => ({ text: `${index + 1}. ${text}`, wrap: true })),
  ]
}

function drawLines(lines, { width, fontPixels }) {
  const margin = Math.round(width * 0.07)
  const measure = createCanvas(10, 10).getContext('2d')
  const laid = lines.flatMap((line) => {
    const size = Math.round(fontPixels * (line.scale ?? 1))
    measure.font = `${line.bold ? 'bold ' : ''}${size}px ${IMAGE_FONT}`
    const rows = line.wrap ? wrapped(measure, line.text, width - margin * 2) : [line.text]
    return rows.map((text) => ({ text, size, bold: line.bold === true }))
  })
  const height = margin * 2 + laid.reduce((total, row) => total + Math.round(row.size * 1.35), 0)
  const canvas = createCanvas(width, height)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#111'
  context.textBaseline = 'top'
  let top = margin
  for (const row of laid) {
    context.font = `${row.bold ? 'bold ' : ''}${row.size}px ${IMAGE_FONT}`
    context.fillText(row.text, margin, top)
    top += Math.round(row.size * 1.35)
  }
  return canvas
}

function seededRandom(seed) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

function rotated(source, degrees, background) {
  const radians = (degrees * Math.PI) / 180
  const sideways = Math.abs(degrees) % 180 === 90
  const canvas = sideways ? createCanvas(source.height, source.width) : createCanvas(source.width, source.height)
  const context = canvas.getContext('2d')
  context.fillStyle = background
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate(radians)
  context.drawImage(source, -source.width / 2, -source.height / 2)
  return canvas
}

function photoLike(source) {
  const tilted = rotated(source, 2.5, '#d9d3c4')
  const canvas = createCanvas(tilted.width, tilted.height)
  const context = canvas.getContext('2d')
  context.filter = 'blur(1.2px)'
  context.drawImage(tilted, 0, 0)
  context.filter = 'none'
  const shade = context.createLinearGradient(0, 0, canvas.width, canvas.height)
  shade.addColorStop(0, 'rgba(0,0,0,0.05)')
  shade.addColorStop(1, 'rgba(0,0,0,0.45)')
  context.fillStyle = shade
  context.fillRect(0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  const random = seededRandom(7)
  for (let index = 0; index < pixels.data.length; index += 4) {
    const noise = (random() - 0.5) * 24
    pixels.data[index] += noise
    pixels.data[index + 1] += noise
    pixels.data[index + 2] += noise
  }
  context.putImageData(pixels, 0, 0)
  return canvas
}

function withExifOrientation(jpeg, orientation) {
  const tiff = Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0])
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), tiff])
  const header = Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255])
  return Buffer.concat([jpeg.subarray(0, 2), header, exif, jpeg.subarray(2)])
}

const HEIC_STUB = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0, 0x6d, 0x69, 0x66, 0x31, 0x68, 0x65, 0x69, 0x63])

function imageFixtures(recipe) {
  const page = drawLines(recipeTextLines(recipe), { width: 1200, fontPixels: 34 })
  const small = drawLines(recipeTextLines(recipe), { width: 600, fontPixels: 17 })
  const blank = createCanvas(1200, 1200)
  const blankContext = blank.getContext('2d')
  blankContext.fillStyle = '#fff'
  blankContext.fillRect(0, 0, 1200, 1200)
  return {
    'clean.png': page.toBuffer('image/png'),
    'exif-rotated.jpg': withExifOrientation(rotated(page, -90, '#fff').toBuffer('image/jpeg', 70), 6),
    'photo-like.jpg': photoLike(page).toBuffer('image/jpeg', 40),
    'sideways.png': rotated(page, 90, '#fff').toBuffer('image/png'),
    'tiny.png': small.toBuffer('image/png'),
    'blank.png': blank.toBuffer('image/png'),
    'iphone.heic': HEIC_STUB,
  }
}

async function scannedPdf(window, recipe, pageCount) {
  const lines = recipeTextLines(recipe)
  const pagesOfLines = Array.from({ length: pageCount }, (_, index) => lines.slice(Math.floor((lines.length * index) / pageCount), Math.floor((lines.length * (index + 1)) / pageCount)))
  const images = pagesOfLines.map((pageLines) => `<img style="display:block;width:100%;page-break-after:always" src="data:image/png;base64,${drawLines(pageLines, { width: 1700, fontPixels: 50 }).toBuffer('image/png').toString('base64')}">`)
  return render(window, `<!doctype html><style>body{margin:0}</style>${images.join('')}`)
}

const STAMP_TEXT = 'Scanned by Cookbook Test Lab - copy 1 of 1 - do not remove!'

function patternImage(width, height, base, line) {
  const canvas = createCanvas(width, height)
  const context = canvas.getContext('2d')
  context.fillStyle = base
  context.fillRect(0, 0, width, height)
  context.strokeStyle = line
  context.lineWidth = 3
  for (let offset = -height; offset < width; offset += 40) {
    context.beginPath()
    context.moveTo(offset, 0)
    context.lineTo(offset + height, height)
    context.stroke()
  }
  return canvas
}

const dataUrl = (canvas) => `data:image/png;base64,${canvas.toBuffer('image/png').toString('base64')}`

function heroPhotoPage(recipe) {
  const hero = dataUrl(patternImage(1500, 1100, '#c9b79c', '#8a6f4d'))
  return page(`<img src="${hero}" style="display:block;width:100%;height:6.6in"><h1>${escape(recipe.title)}</h1>${list('ul', recipe.ingredients.slice(0, 5))}${list('ol', recipe.steps.slice(0, 1))}`)
}

function backgroundTexturePage(recipe) {
  const texture = dataUrl(patternImage(1275, 1650, '#f3eee4', '#e2d9c6'))
  return page(`<img src="${texture}" style="position:absolute;left:0;top:0;width:8.5in;height:11in;z-index:-1"><div style="padding:0.7in"><h1>${escape(recipe.title)}</h1><h2>Ingredients</h2>${list('ul', recipe.ingredients.slice(0, 8))}<h2>Instructions</h2>${list('ol', recipe.steps.slice(0, 2))}</div>`)
}

function stampedScanPage(recipe) {
  const scan = dataUrl(drawLines(recipeTextLines(recipe), { width: 1700, fontPixels: 50 }))
  return `<!doctype html><style>html,body{margin:0;height:10.9in;overflow:hidden}</style><img src="${scan}" style="display:block;width:100%;height:10.8in"><div style="position:absolute;left:0.5in;top:10.5in;font:9pt Helvetica,Arial,sans-serif">${escape(STAMP_TEXT)}</div>`
}

async function scanCandidateFixtures(window) {
  const noMargins = { margins: { top: 0, bottom: 0, left: 0, right: 0 } }
  return {
    'hero-photo-text.pdf': await render(window, heroPhotoPage(recipes.tineats), noMargins),
    'background-texture-text.pdf': await render(window, backgroundTexturePage(recipes.tineats), noMargins),
    'stamped-scan.pdf': await render(window, stampedScanPage(recipes.tineats), noMargins),
  }
}

async function main() {
  await app.whenReady()
  const window = new BrowserWindow({ show: false })
  if (process.argv.includes('--only=scan-candidates')) {
    for (const [name, bytes] of Object.entries(await scanCandidateFixtures(window))) writeFileSync(join(pdfDirectory, name), bytes)
    window.destroy()
    app.quit()
    return
  }
  const single = await render(window, singleColumn(recipes.tineats))
  const outputs = {
    'single-column.pdf': single,
    'two-column.pdf': await render(window, twoColumns(recipes.baker)),
    'no-headings-numbered.pdf': await render(window, noHeadings(recipes.taste)),
    'website-print.pdf': await render(window, websitePrint(recipes.canadian), { displayHeaderFooter: true, headerTemplate: PRINT_HEADER, footerTemplate: PRINT_FOOTER, margins: { top: 0.8, bottom: 0.8 } }),
    'image-only.pdf': await scannedPdf(window, recipes.tineats, 1),
    'scanned-two-page.pdf': await scannedPdf(window, recipes.tineats, 2),
    'thirty-one-pages.pdf': await render(window, thirtyOnePages(recipes.taste)),
    'corrupt.pdf': single.subarray(0, Math.floor(single.length * 0.4)),
    ...(await scanCandidateFixtures(window)),
  }
  mkdirSync(imageDirectory, { recursive: true })
  for (const [name, bytes] of Object.entries(outputs)) writeFileSync(join(pdfDirectory, name), bytes)
  for (const [name, bytes] of Object.entries(imageFixtures(recipes.tineats))) writeFileSync(join(imageDirectory, name), bytes)
  window.destroy()
  app.quit()
}

void main()
