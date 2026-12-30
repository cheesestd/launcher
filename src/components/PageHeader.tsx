import type { ReactNode } from 'react'
import '../styles/17-v8-kit.css'

export function PageHeader({ title, line, children, back }: { title: ReactNode; line?: ReactNode; children?: ReactNode; back?: ReactNode }) {
  return (
    <div className="v8-head">
      {back}
      <div className="v8-head-t">
        <h1>{title}</h1>
        {line ? <span className="v8-head-line">{line}</span> : null}
      </div>
      {children ? <div className="v8-head-act">{children}</div> : null}
    </div>
  )
}
