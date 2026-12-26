import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import menus from './src/menus.json' with { type: 'json' }

// Validate the production package against the files used by this static preview.
const root = join(import.meta.dirname, 'dist')
const entries = readdirSync(root, { withFileTypes: true })
assert(entries.length === 2 && entries.some(e => e.isDirectory() && e.name === 'assets')
  && entries.some(e => e.isFile() && e.name === 'index.html'), 'Unexpected preview root contents')

const assets = readdirSync(join(root, 'assets'), { withFileTypes: true })
const files = new Map()
for (const asset of assets) {
  const match = /^([a-z-]+)-[A-Za-z0-9_-]{8}\.(css|js|webp|svg)$/.exec(asset.name)
  assert(asset.isFile() && match, 'Unexpected preview asset')
  const key = match[1] + '.' + match[2]
  assert(!files.has(key), 'Duplicate asset: ' + key)
  files.set(key, asset.name)
}

const dishes = menus.flatMap(menu => menu.recipes.map(recipe => 'dish-' + recipe.id + '.webp'))
const backgrounds = ['phone', 'garden', 'market', 'supper'].map(name => name + '.webp')
const expected = ['index.js', 'index.css', 'dog.svg', ...dishes, ...backgrounds]
assert(expected.length === files.size && expected.every(name => files.has(name)), 'Missing or extra preview assets')

const html = readFileSync(join(root, 'index.html'), 'utf8')
const js = readFileSync(join(root, 'assets', files.get('index.js')), 'utf8')
const css = readFileSync(join(root, 'assets', files.get('index.css')), 'utf8')
const filenames = new Set(files.values())
const referenced = new Set()
for (const [, url] of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
  assert(url.startsWith('./assets/') && filenames.has(url.slice(9)), 'Invalid HTML resource path')
  referenced.add(url.slice(9))
}
assert(referenced.has(files.get('index.js')) && referenced.has(files.get('index.css')), 'Missing entry point')
const urls = new Set()
for (const [, url] of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
  const name = url.replace(/^\.\//, '')
  assert(filenames.has(name), 'Invalid CSS resource path')
  urls.add(name)
}
const logo = files.get('dog.svg')
assert(referenced.has(logo) && urls.has(logo), 'Header and favicon must use the same logo')
assert.deepEqual(readFileSync(join(root, 'assets', logo)), readFileSync(new URL('./src/images/dog.svg', import.meta.url)))
for (const key of backgrounds) assert(urls.has(files.get(key)), 'Missing background: ' + key)
for (const key of dishes) {
  const name = files.get(key)
  const relative = ['"', "'", '`'].some(quote =>
    js.includes(quote + name + quote) || js.includes(quote + './' + name + quote))
  assert(relative, 'Invalid dish URL: ' + key)
}
assert(js.includes('https://github.com/Xavier-Trump/AIRecipeCraft/tree/16615cd2c90ad542d3a78a336fe20fcf448e2b22'),
  'Missing original archive link')

const forbiddenContent = [
  ['generation endpoint', /\/api\/v1\/recipes\/generate/],
  ['source map reference', /sourceMappingURL|sourceURL\s*=/i],
  ['Vite development client', /@vite\/client\b/i],
  ['old api.config.js reference', /api\.config(?:\.js)?\b/i],
  [
    'secret environment name',
    /\b(?:OPENAI|DEEPSEEK|ANTHROPIC|GEMINI|OPENROUTER|AZURE_OPENAI)_API_KEY\b|\b(?:API_KEY|API_SECRET|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_KEY)\b/i,
  ],
  [
    'secret assignment',
    /\b(?:api[_-]?key|api[_-]?secret|access[_-]?token|refresh[_-]?token|auth[_-]?token|secret[_-]?key|client[_-]?secret|private[_-]?key)\b\s*[:=]\s*["'`][^"'`\s]{8,}/i,
  ],
  [
    'credential token prefix',
    /\b(?:sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})\b/,
  ],
  ['private key marker', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['bearer credential', /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/i],
  ['local development URL', /\b(?:localhost|127\.0\.0\.1)(?::\d+)?\b/i],
]

const text = [html, css, js].join('\n')
for (const [label, pattern] of forbiddenContent) assert(!pattern.test(text), 'Preview contains ' + label)
const sizes = assets.map(asset => statSync(join(root, 'assets', asset.name)).size)
const total = sizes.reduce((sum, size) => sum + size, Buffer.byteLength(html))
console.log('Static preview verified:', assets.length + 1, 'files,', total, 'bytes')
