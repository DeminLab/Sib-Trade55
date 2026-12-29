import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Disposable backend for the Android debug build. Never points at production data.
const directory = mkdtempSync(join(tmpdir(), 'sib-trade-android-qa-'))
const database = join(directory, 'qa.sqlite')
const port = Number(process.env.QA_PORT || 38973)
let server
let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  process.stdin.pause()
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith('sib-trade-android-qa-')) throw new Error('Unsafe cleanup')
  rmSync(directory, { recursive: true, force: true })
}
try {
  const db = new DatabaseSync(database)
  db.exec('CREATE TABLE app_state(key TEXT PRIMARY KEY, payload TEXT NOT NULL); CREATE TABLE catalog_media(path TEXT PRIMARY KEY, content_type TEXT NOT NULL, data BLOB NOT NULL)')
  const insert = db.prepare('INSERT INTO app_state VALUES (?, ?)')
  insert.run('catalog', JSON.stringify({ products: [], categories: [], brands: [] }))
  insert.run('media_imported', '1')
  insert.run('import:metal-catalog:v1', '1')
  for (const key of ['blog', 'cases', 'materials', 'pages']) insert.run('content:' + key, readFileSync('src/data/' + key + '.json', 'utf8'))
  db.close()
  process.env.SQLITE_DATABASE_PATH = database
  const { createAdminAccount } = await import('../src/lib/auth/admin-accounts.mjs')
  await createAdminAccount({ email: 'qa-admin@example.com', password: 'qa-testing-password', name: 'QA administrator' })
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port),
      SQLITE_DATABASE_PATH: database, SQLITE_DATA_DIR: directory, CATALOG_DATA_DIR: directory, ORDERS_DATA_DIR: directory,
      AUTH_SESSION_SECRET: randomBytes(32).toString('hex'), AUTH_COOKIE_SECURE: 'false',
      DATABASE_URL: '', PGHOST: '', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { output = (output + chunk).slice(-2000) })
  let ready = false
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error('QA server exited: ' + output)
    try { if ((await fetch('http://127.0.0.1:' + port + '/api/auth/session')).ok) { ready = true; break } } catch {}
    await new Promise(done => setTimeout(done, 500))
  }
  if (!ready) throw new Error('QA server did not start: ' + output)
  console.log('Android QA server ready on 127.0.0.1:' + port)
  process.stdin.resume()
  process.stdin.once('data', () => { void stop() })
  process.once('SIGINT', () => { void stop() })
  process.once('SIGTERM', () => { void stop() })
  await once(server, 'exit')
} finally {
  await stop()
}
