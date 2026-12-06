// Downloads the CC0 Poly Haven textures + HDRI used by build_tower.py.
// node blender/fetch_textures.mjs
import { mkdir, writeFile, access } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const TEX = ['red_brick', 'beige_wall_001', 'white_plaster_02', 'concrete_floor_02', 'oak_veneer_01', 'pavement_02', 'leafy_grass', 'bark_brown_02']
const MAPS = { Diffuse: 'diff', nor_gl: 'nor', Rough: 'rough' }
const HDRI = 'kloofendal_48d_partly_cloudy_puresky'
const UA = { headers: { 'User-Agent': 'site-build' } }

async function get(url, out) {
  try {
    await access(out)
    return
  } catch {}
  const r = await fetch(url, UA)
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, Buffer.from(await r.arrayBuffer()))
  console.log('saved', out)
}

for (const id of TEX) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`, UA)).json()
  for (const [key, short] of Object.entries(MAPS)) {
    const url = files[key]?.['1k']?.jpg?.url
    if (!url) throw new Error(`${id} has no ${key}`)
    await get(url, join(here, 'textures', id, `${short}.jpg`))
  }
}
const hdri = await (await fetch(`https://api.polyhaven.com/files/${HDRI}`, UA)).json()
await get(hdri.hdri['1k'].hdr.url, join(here, '..', 'public', 'env', 'sky_1k.hdr'))

// 512px copies are what ships inside the .glb (macOS `sips`)
import { execFileSync } from 'node:child_process'
for (const id of TEX)
  for (const short of Object.values(MAPS)) {
    const src = join(here, 'textures', id, `${short}.jpg`)
    execFileSync('sips', ['-Z', '512', '-s', 'formatOptions', '80', src, '--out', join(here, 'textures', id, `${short}_512.jpg`)], { stdio: 'ignore' })
  }
console.log('resized to 512')
