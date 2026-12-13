                                                                                                                 
                                                                  
  
                                                                                                                    
                                                                                                                  
                                                                                                                   
                                                                                        
                                                                                                                   
                                                       
import postcss from 'postcss'

export const CW_STEP = 20
export const cwToken = (px) => Math.round(px / CW_STEP) * CW_STEP

const ONLY_MAX_WIDTH = /^\(\s*max-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/
                                                                                                               
const WINDOW_BOUND = /\.modal|#pjModal|\.topbar|\.lobby|\.lg2|\.login|\.pty/

export function twinSelector(selector, token) {
  if (WINDOW_BOUND.test(selector)) return null
  const root = /^(?::root|html)(?:[:.[][^\s>+~]*)*(?=\s)/.exec(selector)
  if (root) return root[0] + `:where([data-cw~="${token}"])` + selector.slice(root[0].length)
  return `:where(:root[data-cw~="${token}"] .content) ` + selector
}

export function addContentWidthTwins(root) {
  root.walkAtRules('media', (media) => {
    const m = ONLY_MAX_WIDTH.exec(media.params.trim())
    if (!m || media.parent?.type !== 'root') return
    const token = cwToken(Number(m[1]))
    const twins = []
    media.each((node) => {
      if (node.type !== 'rule') return
      const selectors = node.selectors.map((s) => twinSelector(s, token)).filter(Boolean)
      if (selectors.length) twins.push(node.clone({ selectors }))
    })
    if (twins.length) media.after(twins)
  })
}

export function contentWidthCss() {
  return { postcssPlugin: 'epoch-content-width', Once: addContentWidthTwins }
}
contentWidthCss.postcss = true

export const twinsOf = (css) => {
  const root = postcss.parse(css)
  addContentWidthTwins(root)
  return root.toString()
}
