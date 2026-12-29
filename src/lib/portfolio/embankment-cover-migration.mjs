const marker = 'migration:case-1-promenade:v1'
const legacyCovers = new Set([
  '/api/catalog/media/images/products/park-bench-photo-01.webp',
  '/api/catalog/media/images/products/park-bench-photo-01-cutout.png',
  '/api/catalog/media/images/products/1768129378765-780527_medium.webp',
  '/images/products/park-bench-photo-01.webp',
  '/images/products/park-bench-photo-01-cutout.png',
  '/images/products/1768129378765-780527_medium.webp',
])

/** @param {import('node:sqlite').DatabaseSync} db */
export function migrateEmbankmentCover(db) {
  const read = db.prepare('SELECT payload FROM app_state WHERE key = ?')
  if (read.get(marker)) return

  db.exec('BEGIN IMMEDIATE')
  try {
    if (!read.get(marker)) {
      const row = read.get('content:cases')
      if (!row) { db.exec('COMMIT'); return }
      const content = JSON.parse(String(row.payload))
      const project = content.cases?.find((/** @type {{id: string, slug: string}} */ item) =>
        item.id === 'case-1' && item.slug === 'blagoustroystvo-naberezhnoy')
      // Preserve a cover explicitly changed by an administrator.
      if (project?.coverImage && legacyCovers.has(project.coverImage.url)) {
        project.coverImage = {
          url: '/images/cases/embankment-promenade-bench.webp',
          alt: 'Скамья из тёмного дерева и металла на прогулочной набережной',
        }
        db.prepare('UPDATE app_state SET payload = ? WHERE key = ?').run(JSON.stringify(content), 'content:cases')
      }
      db.prepare('INSERT INTO app_state (key, payload) VALUES (?, ?)').run(marker, '1')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
