import type { CSSProperties, ReactNode } from 'react'

interface GlassCardProps {
  children: ReactNode
  style?: CSSProperties
  className?: string
  onClick?: () => void
  radius?: number
  blur?: number
}

export function GlassCard({ children, style, className, onClick, radius = 20, blur = 16 }: GlassCardProps) {
  return (
    <div
      className={className}
      onClick={onClick}
      style={{
        background: 'var(--aurora-glass)',
        // V2: cards are a surface without an outline (Revolut-like)
        border: '1px solid transparent',
        borderRadius: radius,
        backdropFilter: `blur(${blur}px)`,
        WebkitBackdropFilter: `blur(${blur}px)`,
        boxShadow: 'var(--aurora-card-shadow)',
        padding: 16,
        ...style,
      }}
    >
      {children}
    </div>
  )
}
