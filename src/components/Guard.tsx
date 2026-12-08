import { Component, type ReactNode } from 'react'
import { track } from '../lib/telemetry'
import { t } from '../i18n'


export class Guard extends Component<
  { children: ReactNode; what: string; silent?: boolean; onError?: (error: unknown) => void },
  { failed: string | null }
> {
  state: { failed: string | null } = { failed: null }

  static getDerivedStateFromError(error: unknown) {
    return { failed: error instanceof Error ? error.message : String(error) }
  }

  componentDidCatch(error: unknown) {
    console.error('Сломался кусок интерфейса: ' + this.props.what, error)
    
    try {
      this.props.onError?.(error)
    } catch {}
    
    try {
      track('error', { where: 'ui_block', block: this.props.what.slice(0, 40), code: String(error instanceof Error ? error.message : error).slice(0, 160) }, { ok: false })
    } catch {}
  }

  render() {
    if (this.state.failed === null) return this.props.children
    
    if (this.props.silent) return null
    return (
      <div className="card" style={{ display: 'grid', gap: '10px' }}>
        <b>{t('{what} не открылся', { what: t(this.props.what) })}</b>
        <span className="side-cap">{this.state.failed}</span>
        <button className="btn sm secondary" onClick={() => this.setState({ failed: null })}>
          {t('Попробовать снова')}
        </button>
      </div>
    )
  }
}
