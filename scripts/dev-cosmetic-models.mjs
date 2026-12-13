                                                                              
  
                                                                                 
                                                                               
                                                                              
                                                                               
                                                                         
  
                                                                  
  
                                                             
                                                                            
                                                             
                                                                            
                                                               
import { cpSync, createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, resolve } from 'node:path'

export const DEV_MODELS_PATH = '/__dev/cosmetic-models/'
export const DEV_EMOTE_CATALOG_PATH = '/__dev/emote-catalog'
export const DEV_EMOTE_FILES_PATH = '/__dev/emote-files/'
export const COSMETICS_PATH = '/cosmetics-local/'

const AUTHORED_ROOT = join(import.meta.dirname, '..', 'docs', 'emotes')

                                                 
export function authoredDirs(root = AUTHORED_ROOT) {
  if (!existsSync(root)) return []
  return readdirSync(root)
    .map((name) => join(root, name))
    .filter((dir) => existsSync(join(dir, 'catalog.json')))
}

                                                                          
export function authoredCatalog(root = AUTHORED_ROOT) {
  const items = []
  for (const dir of authoredDirs(root)) {
    const file = JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8'))
    for (const item of file.items ?? []) {
      items.push(item.texture && !/^https?:/.test(item.texture) ? { ...item, texture: DEV_EMOTE_FILES_PATH + item.texture } : item)
    }
  }
  return items
}

const sendJson = (res, body) => {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(body)
}

const DEFAULT_DIR = join(
  homedir(),
  'dev/epoch-mod-telemetry/bridges/assets-common/src/main/resources/assets/epoch/cosmetics',
)

   
                                                                             
                                                                        
                                                   
   
export function modelFiles(id) {
  const name = String(id || '').replace(/^geometry\./, '')
  if (!/^[a-z0-9_][a-z0-9_.-]{0,120}$/i.test(name) || name.includes('..')) return []
  return name.startsWith('bundled_') ? [name + '.json'] : ['bundled_' + name + '.json', name + '.json']
}

export function devCosmeticModels() {
  const dir = process.env.EPOCH_COSMETICS_DIR || DEFAULT_DIR
  return {
    name: 'epoch-dev-cosmetic-models',
    apply: 'serve',
    configureServer(server) {
      if (!existsSync(dir)) {
        server.config.logger.warn('[dev-models] нет папки моделей: ' + dir + ' (EPOCH_COSMETICS_DIR)')
      }
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0]
        if (req.method !== 'GET') return next()
        if (url === DEV_EMOTE_CATALOG_PATH) return sendJson(res, JSON.stringify({ items: authoredCatalog() }))
        if (url.startsWith(DEV_EMOTE_FILES_PATH)) {
          const name = decodeURIComponent(url.slice(DEV_EMOTE_FILES_PATH.length))
          const path = /^[a-z0-9_][a-z0-9_.-]{0,120}\.png$/i.test(name) && !name.includes('..')
            ? authoredDirs().map((d) => join(d, name)).find((p) => existsSync(p))
            : undefined
          if (!path) {
            res.statusCode = 404
            return res.end()
          }
          res.setHeader('Content-Type', 'image/png')
          res.setHeader('Cache-Control', 'no-store')
          return res.end(readFileSync(path))
        }
        if (!url.startsWith(DEV_MODELS_PATH)) return next()
        const files = modelFiles(decodeURIComponent(url.slice(DEV_MODELS_PATH.length)))
        const fromMod = files.map((f) => join(dir, f)).find((p) => existsSync(p))
                                                                                              
        const path = fromMod ?? authoredDirs().flatMap((d) => files.map((f) => join(d, f))).find((p) => existsSync(p))
        if (!path) {
          res.statusCode = 404
          res.end('{}')
          return
        }
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', fromMod ? 'max-age=3600' : 'no-store')
        res.end(readFileSync(path))
      })
    },
  }
}

                                                                              
                                                                          
  
                                                                          
                                                                          
                                                                      
                                                                              

const LOCAL_DIR = process.env.EPOCH_COSMETICS_DIR || join(import.meta.dirname, '..', 'cosmetic-source', 'assets', 'millida')
const MIME = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

const slug = (value) =>
  String(value)
    .replace(/[^a-zA-Z0-9_.-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'x'

const cleanName = (name) =>
  String(name || '')
    .replace(/millida/gi, 'Epoch')
    .replace(/\s+/g, ' ')
    .trim()

let catalogCache = null

export function cosmeticsCatalog(dir = LOCAL_DIR) {
  if (catalogCache && catalogCache.dir === dir) return catalogCache.data
  const manifestFile = join(dir, 'cosmetics', 'manifest.json')
  const catalogFile = join(dir, 'catalog.json')
  if (!existsSync(manifestFile) || !existsSync(catalogFile)) return null
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
  const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'))
  const byId = new Map((catalog.items || []).map((item) => [item.id, item]))
  const models = join(dir, 'cosmetics', 'models')
  const textures = join(dir, 'cosmetics', 'textures')
  const previews = join(dir, 'previews')
  const masks = join(dir, 'masks')
  const emissive = join(dir, 'emissive')
  const items = []

  for (const row of manifest.items || []) {
    if (!row.modelFile || !existsSync(join(models, row.modelFile))) continue
    if (row.slot === 'BANNER') continue
    const source = byId.get(row.id) || {}
    const textureFile = row.textureFile && existsSync(join(textures, row.textureFile)) ? row.textureFile : null
    const previewName = slug(row.id) + '.png'
    const previewFile = existsSync(join(previews, previewName)) ? previewName : null
    const glowName = slug(row.id) + '.png'
    const glowFile = existsSync(join(emissive, glowName)) ? glowName : null
    const variants = []
    for (const variant of source.variants || []) {
      if (!variant || !variant.name) continue
      const variantFile = slug(row.id + '~' + variant.name) + '.png'
      const sameAsBase = !!(variant.texture && source.texture && variant.texture === source.texture)
      const variantTexture = existsSync(join(textures, variantFile)) ? variantFile : sameAsBase ? textureFile : null
      const variantPreview = existsSync(join(previews, variantFile)) ? variantFile : sameAsBase ? previewFile : null
      const variantGlow = existsSync(join(emissive, variantFile)) ? variantFile : sameAsBase ? glowFile : null
      if (!variantTexture && !variantPreview) continue
      variants.push({
        name: String(variant.name),
        color: variant.color ? String(variant.color) : null,
        title: cleanName(variant.title || source.name || row.name),
        textureFile: variantTexture,
        previewFile: variantPreview,
        glowFile: variantGlow,
      })
    }
    const maskFiles = {}
    for (const [key, url] of Object.entries(source.masks || {})) {
      if (typeof url !== 'string' || !url) continue
      const file = slug(row.id + '~' + key) + '.png'
      if (existsSync(join(masks, file))) {
        maskFiles[key] = COSMETICS_PATH + 'masks/' + encodeURIComponent(file)
      }
    }
    items.push({
      id: row.id,
      name: cleanName(row.name || source.name || row.id),
      slot: row.slot,
      tags: Array.isArray(source.tags) ? source.tags.map(String) : [],
      rarity: source.rarity || null,
      model: row.model || null,
      animation: row.animation || null,
      modelFile: row.modelFile,
      textureFile,
      previewFile,
      glowFile,
      development: row.slot === 'CAPE' && !textureFile,
      releasedAt: source.releasedAt || null,
      sales30d: Number(source.sales30d) || 0,
      hides: source.hides && typeof source.hides === 'object' ? source.hides : null,
      masks: Object.keys(maskFiles).length ? maskFiles : null,
      side: source.side || null,
      variants,
    })
  }

  const data = { version: 1, source: 'local', items }
  catalogCache = { dir, data }
  return data
}

function assetName(raw) {
  const name = decodeURIComponent(String(raw || ''))
  return /^[a-zA-Z0-9_.~-]+$/.test(name) && !name.includes('..') ? name : null
}

function sendCatalog(res, body) {
  res.setHeader('Content-Type', MIME['.json'])
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

export function localCosmetics() {
  let outDir = ''
  let serving = false
  const missing = () => !existsSync(join(LOCAL_DIR, 'cosmetics', 'manifest.json'))
  return {
    name: 'epoch-local-cosmetics',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
      serving = config.command === 'serve'
    },
    configureServer(server) {
      if (missing()) {
        server.config.logger.warn('[local-cosmetics] каталог не найден: ' + LOCAL_DIR)
        return
      }
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0]
        if (req.method !== 'GET' || !url.startsWith(COSMETICS_PATH)) return next()
        const rest = decodeURIComponent(url.slice(COSMETICS_PATH.length))
        if (rest === 'catalog.json') {
          const data = cosmeticsCatalog(LOCAL_DIR)
          if (!data) {
            res.statusCode = 404
            return res.end('{}')
          }
          return sendCatalog(res, data)
        }
        const match = /^(models|textures|previews|masks|emissive)\/(.+)$/.exec(rest)
        if (!match) {
          res.statusCode = 404
          return res.end()
        }
        const name = assetName(match[2])
        const folder =
          match[1] === 'models'
            ? join(LOCAL_DIR, 'cosmetics', 'models')
            : match[1] === 'textures'
              ? join(LOCAL_DIR, 'cosmetics', 'textures')
              : match[1] === 'masks'
                ? join(LOCAL_DIR, 'masks')
                : match[1] === 'emissive'
                  ? join(LOCAL_DIR, 'emissive')
                  : join(LOCAL_DIR, 'previews')
        const file = name ? join(folder, name) : null
        if (!file || !existsSync(file) || !statSync(file).isFile()) {
          res.statusCode = 404
          return res.end()
        }
        res.setHeader('Content-Type', MIME[extname(file).toLowerCase()] || 'application/octet-stream')
        res.setHeader('Content-Length', statSync(file).size)
        res.setHeader('Cache-Control', 'max-age=3600')
        createReadStream(file).pipe(res)
      })
    },
    closeBundle() {
      if (!serving && process.env.EPOCH_LOCAL_COSMETICS !== '1') return
      if (missing() || !outDir) return
      const data = cosmeticsCatalog(LOCAL_DIR)
      if (!data) return
      const target = join(outDir, 'cosmetics-local')
      for (const folder of ['models', 'textures', 'previews', 'masks', 'emissive']) {
        const from =
          folder === 'models' || folder === 'textures' ? join(LOCAL_DIR, 'cosmetics', folder) : join(LOCAL_DIR, folder)
        if (existsSync(from)) cpSync(from, join(target, folder), { recursive: true })
      }
      writeFileSync(join(target, 'catalog.json'), JSON.stringify(data))
    },
  }
}
