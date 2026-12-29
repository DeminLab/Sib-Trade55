import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'

const directory = mkdtempSync(join(tmpdir(), 'sib-trade-layout-'))
const database = join(directory, 'test.sqlite')
let server, browser, output = ''
try {
  const db = new DatabaseSync(database)
  db.exec('CREATE TABLE app_state(key TEXT PRIMARY KEY, payload TEXT NOT NULL)')
  const insert = db.prepare('INSERT INTO app_state VALUES (?, ?)')
  insert.run('catalog', JSON.stringify({ products: [], categories: [], brands: [] }))
  insert.run('media_imported', '1')
  insert.run('import:metal-catalog:v1', '1')
  for (const key of ['blog', 'cases', 'materials', 'pages']) insert.run(`content:${key}`, readFileSync(`src/data/${key}.json`, 'utf8'))
  db.close()
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(done => socket.close(done))
  const base = `http://127.0.0.1:${port}`
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port), SQLITE_DATABASE_PATH: database,
      DATABASE_URL: '', PGHOST: '', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout.on('data', chunk => { output = (output + chunk).slice(-2000) })
  server.stderr.on('data', chunk => { output = (output + chunk).slice(-2000) })
  let ready = false
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(output)
    try { if ((await fetch(base + '/shop')).ok) { ready = true; break } } catch {}
    await new Promise(done => setTimeout(done, 500))
  }
  if (!ready) throw new Error(output)
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 320, height: 900 } })
  const failures = []
  for (const path of ['/policies/privacy', '/cases/blagoustroystvo-naberezhnoy']) {
    await page.goto(base + path, { waitUntil: 'networkidle' })
    const size = await page.evaluate(() => ({
      width: innerWidth, scroll: document.documentElement.scrollWidth,
      elements: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 12).map(el => ({ tag: el.tagName, class: el.getAttribute('class'), text: el.textContent?.slice(0, 60), right: Math.round(el.getBoundingClientRect().right) })),
    }))
    if (size.scroll > size.width + 1) failures.push({ path, ...size })
  }
  console.log(JSON.stringify({ checked: 2, failures }, null, 2))
  if (failures.length) process.exitCode = 1
} finally {
  await browser?.close()
  if (server && server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped }
  if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith('sib-trade-layout-')) throw new Error('Unsafe cleanup')
  rmSync(directory, { recursive: true, maxRetries: 10, retryDelay: 200 })
}
