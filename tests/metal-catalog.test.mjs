import test from "node:test"
import assert from "node:assert/strict"
import { readFile, access } from "node:fs/promises"
import { join } from "node:path"

const items = JSON.parse(await readFile(new URL("../src/data/metal-catalog.json", import.meta.url), "utf8"))

test("all source product sheets are represented exactly once", () => {
  const excluded = new Set([1, 2, 18, 79, 84, 93, 120, 121])
  const expected = Array.from({ length: 121 }, (_, i) => i + 1).filter(page => !excluded.has(page))
  assert.deepEqual(items.map(item => item.sourcePage), expected)
  assert.equal(new Set(items.map(item => item.slug)).size, items.length)
})

test("each item has local media, a category and proposed work stages", async () => {
  const categories = new Set(["Люди / животные", "Каркасы", "Арт-объекты", "ИИ-генерация"])
  for (const item of items) {
    assert.match(item.slug, /^\d{3}-[a-z0-9-]+$/)
    assert.ok(categories.has(item.category))
    assert.ok(item.name && item.dimensions && item.description && item.application)
    assert.ok(Number.isInteger(item.days) && item.days > 0)
    assert.ok(item.price === null || Number.isInteger(item.price) && item.price > 0)
    assert.ok(item.process.length >= 3)
    assert.equal(item.image, `/images/metal-catalog/${item.slug}.webp`)
    await access(join(process.cwd(), "public", item.image))
  }
})
