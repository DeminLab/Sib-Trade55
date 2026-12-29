import metalCatalog from "@/data/metal-catalog.json"
import type { Category, Product } from "@/types"
import { metalCategoryImage } from "./metal-category-image.mjs"
import { metalCutoutUrl } from "./metal-cutout-images.mjs"

export const metalSource = "https://catalog2026.tilda.ws/2026"
export const metalRootId = "metal-catalog-root"
export const metalSourceImages = metalCatalog.map(item => item.image)

const groups = [
  { name: "Люди / животные", slug: "lyudi-zhivotnye", description: "Декоративные фигуры людей и животных." },
  { name: "Каркасы", slug: "karkasy", description: "Пространственные конструкции и композиции под подсветку." },
  { name: "Арт-объекты", slug: "art-obekty", description: "Декоративные объекты и малые архитектурные формы." },
  { name: "ИИ-генерация", slug: "ii-generatsiya", description: "Концепции объектов по визуализациям. Конструктив уточняется при расчёте." },
]

export const metalCategoryId = (name: string) => `metal-category-${groups.find(group => group.name === name)?.slug ?? "other"}`

export function metalCategories(parentId?: string): Category[] {
  return [
    { id: metalRootId, name: "Металлические скульптуры и арт-объекты", slug: "metallicheskie-skulptury-art-obekty", description: "Подбор декоративных конструкций и арт-объектов по каталогу.", image: { ...metalCategoryImage }, ...(parentId ? { parentId } : {}), order: 90 },
    ...groups.map((group, index) => ({
      id: metalCategoryId(group.name), name: group.name, slug: `metal-${group.slug}`,
      description: group.description, parentId: metalRootId, order: (index + 1) * 10,
    })),
  ]
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!)
}

export const metalProducts: Product[] = metalCatalog.map(item => {
  const id = `metal-product-${item.slug}`
  const image = { url: metalCutoutUrl(item.image), alt: `Визуализация «${item.name}»` }
  const price = item.price == null ? "Не указана" : `${item.price.toLocaleString("ru-RU")} ₽`
  const body = [
    `<h3>Применение</h3><p>${escapeHtml(item.application)}</p>`,
    `<h3>Параметры исходного каталога</h3><p>Габариты — ${escapeHtml(item.dimensions)}. Срок изготовления — ${item.days} дн. Стоимость изделия в источнике — ${price}.</p>`,
    item.garlandPrice ? `<p>Гирлянда в исходном расчёте — ${item.garlandPrice.toLocaleString("ru-RU")} ₽.</p>` : "",
    item.notes ? `<p>${escapeHtml(item.notes)}</p>` : "",
    "<h3>Предлагаемый порядок работ</h3><ol>",
    ...item.process.map(stage => `<li>${escapeHtml(stage)}</li>`),
    "</ol>",
    `<p>Данные из <a href="${metalSource}">каталога 2026</a>, лист ${item.sourcePage}. Стоимость и сроки требуют подтверждения для конкретного заказа.</p>`,
    `<p><a href="/cases/metal-${item.slug}">Подробнее о концепции и этапах</a></p>`,
  ].join("")
  return {
    id, slug: `metal-${item.slug}`, name: item.name, description: item.description, body,
    images: [image], status: "active", brandId: "brand-supplied-products",
    categoryIds: [metalCategoryId(item.category)], tags: ["арт-объект", "металлоконструкция", item.category],
    variants: [{
      id: `metal-variant-${item.slug}`, productId: id, sku: `MT-2026-${String(item.sourcePage).padStart(3, "0")}`,
      name: item.name, price: 0, priceOnRequest: true, currency: "RUB",
      inventory: { quantity: 0, trackInventory: false, allowBackorder: true },
      options: [{ name: "Габариты", value: item.dimensions }], images: [image],
    }],
    rating: 0, reviewCount: 0, featured: false, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  }
})
