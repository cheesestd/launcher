import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { contentWidthCss } from './scripts/content-width-css.mjs'
import { oldWebKitCss } from './scripts/old-webkit-css.mjs'
import { devCosmeticModels, localCosmetics } from './scripts/dev-cosmetic-models.mjs'

                                                                                    
                                                
                                                                                                         
                                                                                                            
                                                                    
                                                                                                                
                                                                                                           
                                                                                              
                                                                                    
const mediaRemote = process.env.MEDIA_REMOTE === '1'
const mediaFile = (p: string) => fileURLToPath(new URL('media/' + p, import.meta.url))
const bundledVideos = ['bg1', 'bg2', 'bg3', 'bg4'].filter((id) => existsSync(mediaFile('bg/' + id + '.mp4')))
const hasBundledMusic = existsSync(mediaFile('music/01-starlight-city.mp3'))

                                                                                                                 
                                                                                                     
function bundledMedia(): Plugin {
  let out = ''
  return {
    name: 'bundled-media',
    apply: 'build',
    configResolved(config) {
      out = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      if (mediaRemote || !existsSync(mediaFile(''))) return
      cpSync(mediaFile(''), join(out, 'media'), {
        recursive: true,
        filter: (src) => !/[\\/](manifest\.json|\.[^\\/]*)$/.test(src),
      })
    },
  }
}

                                                                                                          
function devMedia(): Plugin {
  return {
    name: 'dev-media',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/media', (req, res, next) => {
        const rel = decodeURIComponent((req.url || '').split('?')[0]!).replace(/^\/+/, '')
        const file = mediaFile(rel)
        if (!rel || rel.includes('..') || !existsSync(file) || !statSync(file).isFile()) return next()
        res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream')
        res.setHeader('Content-Length', statSync(file).size)
        createReadStream(file).pipe(res)
      })
    },
  }
}

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
}

export default defineConfig(({ mode }) => {
                                                                                             
  const env = loadEnv(mode, process.cwd(), 'MILLI_TEST_')
  return {
  plugins: [react(), oldWebKitCss(), devCosmeticModels(), localCosmetics(), devMedia(), bundledMedia()],
  css: { postcss: { plugins: [contentWidthCss()] } },
  clearScreen: false,
  define: {
    __BUNDLED_VIDEOS__: JSON.stringify(bundledVideos),
    __HAS_BUNDLED_MUSIC__: JSON.stringify(hasBundledMusic),
    __MEDIA_REMOTE__: JSON.stringify(mediaRemote),
  },
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/src-tauri/**', '**/*.png', '**/*.jpg', '**/*.jpeg', '**/*.webp'] },
                                                                       
                                                                          
                                                                             
                                                                          
                                                                 
    proxy: {
      ...(env.MILLI_TEST_URL
        ? {
            '/milli-test': {
              target: env.MILLI_TEST_URL,
              changeOrigin: true,
              rewrite: (p: string) => p.replace(/^\/milli-test/, ''),
              headers: { 'X-Milli-Token': env.MILLI_TEST_TOKEN ?? '' },
            },
          }
        : {}),
                                                                                                          
      '/mlu-site': {
        target: process.env.MLU_SITE || 'http://127.0.0.1:3037',
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/mlu-site/, ''),
      },
      '/papi': {
        target: 'https://api.cheesestd.xyz',
        changeOrigin: true,
        secure: true,
        rewrite: (p) => p.replace(/^\/papi/, ''),
        bypass: (req, res) => {
          if (process.env.EPOCH_DEV_TELEMETRY !== '1' && /\/launcher\/(telemetry|heartbeat)/.test(req.url || '') && res) {
            res.statusCode = 204
            res.end()
            return false
          }
          return undefined
        },
      },
    },
  },
                                                                                      
                                                                    
  build: {
    target: ['es2020', 'safari13'],
                                                                                                                   
                                                                                                                                     
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'call', test: /src[\\/](state[\\/]call|lib[\\/]call[\\/])/ }] } } },
  },
  }
})
