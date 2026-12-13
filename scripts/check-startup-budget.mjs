import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

                                                                                              
                                                                                                 
                                                                                                 
                                                                                              
                                                                                          
                                                                                                      
                                                                                     
                                                                                             
                                                                                                     
                                                                                                         
                                                                                                     
                                                        
                                                                                                     
                                                                                                       
                                                                                                   
                                                                                                   
                                                                                           
                                                                                                       
                                                                                                  
                                                                                                          
                                                  
                                                                                                          
                                                                                                       
                                                                                                                 
                                                                                                                    
                                                                                                  
                                                                                                              
                                                                                    
  
                                                                                                             
                                                                                            
  
                                                                                                                     
                                                                                  
                                                                                                                  
                                                                                                               
                                                                                                                     
                                                                                                             
                                                                                                         
                                                                                                       
                                                                                                          
                                                                                                         
                                                                                                          
  
                                                                                                               
                                                                                                                       
                                                                                                                
  
                                                                                                                   
                                                                                                          
  
                                                                                                                       
                                                                                                                 
                                                                                                                        
  
                                                                                                                                                                                          
                                                                                                                        
                                                                                                                       
  
                                                                                                                  
                                                                                                                   
                                                                                                                      
                                                                                                                    
                                                                                                               
  
                                                                                                                 
                                                                                                                           
  
                                                                                                                          
                                                                                                                       
                                                                                                              
                                                                                                                      
                                                                                                                        
                                                                                                                             
  
                                                                                           

const LIMITS = {
                                                                           
  entryJs: 352_700,
                                                         
  startJs: 857_000,
                                  
  startCss: 411_500,
                                                                                                    
                                                                 
  startJsGzip: 328_400,
}
const TARGET_ENTRY_JS = 300_000

                                                                                                      
const FORBIDDEN = [
  /^three[.-]/,
  /^mine3d-/,
  /^lamejs-/,
  /^chestScene-/,
  /^LobbyCharacter-/,
  /^outfitSnapshot-/,
  /^(Play|PlayHub|Rubies|Skins|Friends|Settings|Messages|Hosting|Top|Servers|Mods|Builds|Pvp|Plus|Premium|ShopKit|SiteCatalog|InstancePage|MilliDock|Milli|CallPanel|Overlay|centrifuge)-/,
]

const root = join(process.cwd(), 'dist')
const html = readFileSync(join(root, 'index.html'), 'utf8')
const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])
if (!files.length) throw new Error('в dist/index.html нет ссылок на assets: сначала vite build')

const entry = files.find((f) => /\/index-[^/]+\.js$/.test(f))
if (!entry) throw new Error('в dist/index.html нет входного index-*.js')

let startJs = 0
let startJsGzip = 0
let startCss = 0
let entryJs = 0
const bad = []
for (const f of files) {
  const buf = readFileSync(join(root, f))
  const name = f.replace('assets/', '')
  if (f.endsWith('.css')) {
    startCss += buf.length
    continue
  }
  startJs += buf.length
  startJsGzip += gzipSync(buf).length
  if (f === entry) entryJs = buf.length
  if (FORBIDDEN.some((re) => re.test(name))) bad.push(name)
}

const kb = (n) => (n / 1000).toFixed(0) + ' КБ'
const rows = [
  ['index-*.js', entryJs, LIMITS.entryJs],
  ['стартовый JS', startJs, LIMITS.startJs],
  ['стартовый JS (gzip)', startJsGzip, LIMITS.startJsGzip],
  ['стартовый CSS', startCss, LIMITS.startCss],
]
const over = []
for (const [label, value, limit] of rows) {
  console.log(`${label.padEnd(22)} ${kb(value).padStart(8)} из ${kb(limit)}`)
  if (value > limit) over.push(`${label}: ${kb(value)} > ${kb(limit)}`)
}
if (entryJs > TARGET_ENTRY_JS) console.log(`цель владельца: index ≤ ${kb(TARGET_ENTRY_JS)} (сейчас ${kb(entryJs)})`)

if (bad.length) over.push('в стартовом наборе тяжёлые чанки: ' + bad.join(', '))
if (over.length) {
  throw new Error(
    'бюджет стартового набора превышен — ' +
      over.join('; ') +
      '. Вынеси новое из стартового кода в import() / lazyHost (src/lib/lateMount.tsx) или подними лимит в scripts/check-startup-budget.mjs с причиной в коммите',
  )
}
console.log('Бюджет стартового набора соблюдён')
