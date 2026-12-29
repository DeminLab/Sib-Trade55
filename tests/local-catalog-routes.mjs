import { backup, DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'

// Test a consistent local snapshot. The application never opens the source database.
const source = resolve(process.env.SQLITE_DATABASE_PATH ?? 'data/catalog.sqlite')
const directory = mkdtempSync(join(tmpdir(), 'sib-trade-route-sweep-'))
const snapshot = join(directory, 'snapshot.sqlite')
let server
let output = ''
try {
  const db = new DatabaseSync(source, { readOnly: true })
  try { await backup(db, snapshot) } finally { db.close() }
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(done => socket.close(done))
  const base = `http://127.0.0.1:${port}`
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port),
      SQLITE_DATABASE_PATH: snapshot, SQLITE_DATA_DIR: directory, CATALOG_DATA_DIR: directory, ORDERS_DATA_DIR: directory,
      DATABASE_URL: '', PGHOST: '', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '',
      AUTH_SESSION_SECRET: randomBytes(32).toString('hex') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout.on('data', chunk => { output = (output + chunk).slice(-4000) })
  server.stderr.on('data', chunk => { output = (output + chunk).slice(-4000) })
  let ready = false
  for (let i = 0; i < 180; i++) {
    if (server.exitCode !== null) throw new Error(`Server stopped: ${output}`)
    try { if ((await fetch(`${base}/shop`, { signal: AbortSignal.timeout(10000) })).ok) { ready = true; break } } catch {}
    await new Promise(done => setTimeout(done, 500))
  }
  if (!ready) throw new Error(`Server did not start: ${output}`)
  // Release SQLite handles before deleting the snapshot on Windows.
  const reader = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync(process.argv[1], { readOnly: true });
    const read = key => JSON.parse(db.prepare('SELECT payload FROM app_state WHERE key=?').get(key).payload);
    const catalog = read('catalog');
    const products = catalog.products.filter(p => p.status === 'active');
    const used = new Set(products.flatMap(p => p.categoryIds));
    for (let changed = true; changed;) {
      changed = false;
      for (const c of catalog.categories) if (used.has(c.id) && c.parentId && !used.has(c.parentId)) { used.add(c.parentId); changed = true }
    }
    const visible = items => items.filter(i => !i.archived).map(i => i.slug);
    console.log(JSON.stringify([
      ...products.map(p => '/' + p.slug),
      ...catalog.categories.filter(c => used.has(c.id)).map(c => '/' + c.slug),
      ...catalog.brands.map(b => '/' + b.slug),
      ...visible(read('content:cases').cases).map(s => '/cases/' + s),
      ...visible(read('content:blog').posts).map(s => '/blog/' + s),
      ...visible(read('content:pages').pages).map(s => '/pages/' + s)
    ])); db.close();
  `, snapshot], { encoding: 'utf8' })
  if (reader.status !== 0) throw new Error(reader.stderr)
  const routes = [...new Set(JSON.parse(reader.stdout))]
  const failures = []
  let index = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (index < routes.length) {
      const path = routes[index++]
      try {
        const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(60000) })
        const html = await response.text()
        const headings = (html.match(/<h1[ >]/g) ?? []).length
        if (response.status !== 200 || headings !== 1 || /<h1[^>]*>Страница не найдена/.test(html)) {
          failures.push({ path, status: response.status, headings })
        }
      } catch (error) { failures.push({ path, error: error.message }) }
    }
  }))
  console.log(JSON.stringify({ checked: routes.length, passed: routes.length - failures.length, failures }, null, 2))
  if (failures.length) process.exitCode = 1
} finally {
  if (server && server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped }
  if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith('sib-trade-route-sweep-')) throw new Error('Unsafe cleanup')
  rmSync(directory, { recursive: true, maxRetries: 10, retryDelay: 200 })
}
