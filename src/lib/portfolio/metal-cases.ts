import metalCatalog from "@/data/metal-catalog.json"
import type { CaseProject } from "@/types"
import { metalCutoutUrl } from "../catalog/metal-cutout-images.mjs"

const categorySlugs: Record<string, string> = {
  "Люди / животные": "lyudi-zhivotnye",
  "Каркасы": "karkasy",
  "Арт-объекты": "art-obekty",
  "ИИ-генерация": "ii-generatsiya",
}

/** Catalog references are concepts, and do not claim a completed commission. */
export const metalCases: CaseProject[] = metalCatalog.map((item) => {
  const image = { url: metalCutoutUrl(item.image), alt: `Визуализация изделия «${item.name}»` }
  return {
    id: `metal-concept-${item.slug}`,
    slug: `metal-${item.slug}`,
    title: item.name,
    excerpt: item.description,
    description: `${item.description} Материал представлен как концепция из каталога 2026 года. Заказчик и факт реализации в источнике не указаны.`,
    task: `${item.application || "Назначение и площадка определяются заказчиком."} Заказчик конкретного проекта в источнике не указан.`,
    solution: `При подготовке к изготовлению потребуется согласовать техническое задание, конструктив и способ крепления. ${item.notes || "Предлагаемые этапы приведены ниже."}`,
    result: "Для запуска в работу необходимо подтвердить размеры, материалы, стоимость и условия монтажа с заказчиком.",
    category: item.category,
    categorySlug: categorySlugs[item.category] ?? "metallicheskie-obekty",
    coverImage: image,
    gallery: [],
    materials: ["Материалы и покрытие уточняются по техническому заданию"],
    characteristics: [
      { label: "Габариты", value: item.dimensions || "Уточняются" },
      { label: "Срок по каталогу", value: item.days == null ? "Уточняется" : `${item.days} дн.` },
      { label: "Стоимость по каталогу", value: item.price == null ? "По запросу" : `${item.price.toLocaleString("ru-RU")} ₽` },
      ...(item.garlandPrice == null ? [] : [{ label: "Стоимость гирлянды по каталогу", value: `${item.garlandPrice.toLocaleString("ru-RU")} ₽` }]),
      { label: "Источник", value: `Каталог 2026, страница ${item.sourcePage}` },
    ],
    productionStages: item.process.map((description, index) => ({ title: `Этап ${index + 1}`, description })),
    featured: false,
    publishedAt: "2026-01-01",
  }
})

export function isMetalConcept(project: CaseProject) {
  return project.id.startsWith("metal-concept-")
}

export const metalCatalogSource = "https://catalog2026.tilda.ws/2026"
