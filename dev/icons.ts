// Draws each SVG in icons/ as a Discord emoji's picture and writes them all into src/pictures.ts, where
// the Worker finds them. Run it with `npm run icons` after changing an icon.

import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"

import sharp from "sharp"

const ROOT = path.join(import.meta.dirname, "..")
/** The side of an emoji's picture, as Discord asks for it. */
const EMOJI_PX = 128
/** The side of the icon in it. */
const ICON_PX = 80

/**
 * An icon as its emoji's picture: at its left edge, so a line that starts with one lines up with the
 * lines above and below it, and in the middle from top to bottom. What's left of the picture on its
 * right is the gap before the text, so src/message.ts puts no space between them.
 */
async function emojiPicture(svg: string): Promise<Buffer> {
  const { data, info } = await sharp(svg, { density: 300 }).resize(ICON_PX, ICON_PX).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const drawn = (x: number) => Array.from({ length: ICON_PX }, (_, y) => data[(y * ICON_PX + x) * info.channels + 3] ?? 0).some((alpha) => alpha > 16)
  const left = Array.from({ length: ICON_PX }, (_, x) => x).findIndex(drawn)
  const margin = (EMOJI_PX - ICON_PX) / 2
  return sharp(data, { raw: info })
    .extract({ left, top: 0, width: ICON_PX - left, height: ICON_PX })
    .extend({ top: margin, bottom: margin, right: EMOJI_PX - ICON_PX + left, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ palette: true })
    .toBuffer()
}

const entries: string[] = []
for (const file of fs.readdirSync(path.join(ROOT, "icons")).filter((name) => name.endsWith(".svg"))) {
  const picture = await emojiPicture(path.join(ROOT, "icons", file))
  const key = path.basename(file, ".svg")
  const hash = createHash("sha256").update(picture).digest("hex").slice(0, 8)
  entries.push(`  ${key}: { name: "${key}_${hash}", png: "${picture.toString("base64")}" },`)
}
fs.writeFileSync(
  path.join(ROOT, "src", "pictures.ts"),
  `// Written by \`npm run icons\` from icons/: each icon's picture in base64, and the name its emoji gets,
// which carries the picture's hash. Discord can't change an emoji's picture, so a redrawn icon is a
// new emoji, under a new name.

export const PICTURES = {
${entries.join("\n")}
}
`,
)
