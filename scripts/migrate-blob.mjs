import { list, put } from "@vercel/blob"

const OLD = process.env.OLD_BLOB_TOKEN
const NEW = process.env.NEW_BLOB_TOKEN
const DRY_RUN = process.env.DRY_RUN === "1"

if (!OLD || !NEW) {
  console.error("❌ Set OLD_BLOB_TOKEN and NEW_BLOB_TOKEN.")
  process.exit(1)
}
if (OLD === NEW) {
  console.error("❌ OLD and NEW are the same token — use the client's token as NEW.")
  process.exit(1)
}

async function listAll(token) {
  const all = []
  let cursor
  do {
    const page = await list({ token, cursor, limit: 1000 })
    all.push(...page.blobs)
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)
  return all
}

const origin = (url) => new URL(url).origin

const files = await listAll(OLD)
const totalMb = (files.reduce((s, f) => s + f.size, 0) / 1024 / 1024).toFixed(1)
console.log(`Old store: ${files.length} files, ${totalMb} MB`)
if (files.length === 0) process.exit(0)

const oldOrigin = origin(files[0].url)
console.log(`Old address: ${oldOrigin}`)

if (DRY_RUN) {
  for (const f of files) console.log(`  ${f.pathname}  (${(f.size / 1024).toFixed(0)} kB)`)
  console.log("\nDRY RUN — nothing copied. Run again without DRY_RUN=1 to copy.")
  process.exit(0)
}

let newOrigin = null
let copied = 0
const failed = []

for (const f of files) {
  try {
    const res = await fetch(f.url)
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`)
    const body = Buffer.from(await res.arrayBuffer())
    const result = await put(f.pathname, body, {
      access: "public",
      token: NEW,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: res.headers.get("content-type") ?? undefined,
    })
    newOrigin ??= origin(result.url)
    copied++
    console.log(`✓ ${copied}/${files.length}  ${f.pathname}`)
  } catch (error) {
    failed.push(f.pathname)
    console.error(`✗ ${f.pathname}: ${error.message}`)
  }
}

console.log(`\nCopied ${copied} of ${files.length} files.`)
if (failed.length) {
  console.log(`⚠ ${failed.length} failed — run the script again, then continue:`)
  for (const p of failed) console.log(`  ${p}`)
}
if (!newOrigin) process.exit(1)

console.log(`
New address: ${newOrigin}

──────── 1. Run this SQL in the CLIENT's Neon → SQL Editor ────────

UPDATE "WorkPermit"
SET "pdfUrl" = REPLACE("pdfUrl", '${oldOrigin}', '${newOrigin}')
WHERE "pdfUrl" LIKE '${oldOrigin}%';

UPDATE "ToolboxTalkCard"
SET "imageUrl" = REPLACE("imageUrl", '${oldOrigin}', '${newOrigin}')
WHERE "imageUrl" LIKE '${oldOrigin}%';

──────── 2. In VS Code: Find & Replace in all files (Ctrl+Shift+H) ────────

Find:     ${oldOrigin.replace("https://", "")}
Replace:  ${newOrigin.replace("https://", "")}
`)