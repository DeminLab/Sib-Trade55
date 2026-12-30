import { readFile, writeFile, unlink } from "node:fs/promises";
import sharp from "sharp";

// Import one generated transparent product image from a temporary base64 file.
const slug = process.argv[2];
if (!slug || !/^\d{3}-[a-z0-9-]+$/.test(slug)) throw new Error("Invalid image slug");
const temporary = `tmp-imagegen-${slug}.b64`;
const input = Buffer.from((await readFile(temporary, "utf8")).replace(/\s/g, ""), "base64");
const metadata = await sharp(input).metadata();
const stats = await sharp(input).stats();
if (!metadata.hasAlpha || stats.channels[3].min > 32) throw new Error("Transparent image required");
const result = await sharp(input)
  .resize(800, 600, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .webp({ quality: 92, alphaQuality: 100 })
  .toBuffer();
await writeFile(`public/images/metal-cutouts/${slug}.webp`, result);
await unlink(temporary);
