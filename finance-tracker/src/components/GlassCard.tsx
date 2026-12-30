import type { CSSProperties, ReactNode } from 'react'

interface GlassCardProps {
  children: ReactNode
  style?: CSSProperties
  className?: string
  onClick?: () => void
  radius?: number
}

export function GlassCard({ children, style, className, onClick, radius = 22 }: GlassCardProps) {
  return (
    <div
      className={className ? `glass-card ${className}` : 'glass-card'}
      onClick={onClick}
      style={{
        // V2: cards are a surface without an outline; the fill is in .glass-card (index.css)
        border: '1px solid transparent',
        borderRadius: radius,
        boxShadow: 'var(--aurora-card-shadow)',
        padding: 16,
        ...style,
      }}
    >
      {children}
    </div>
  )
}
