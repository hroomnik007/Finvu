import { Tag } from 'lucide-react'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'

/** The category's icon on a soft square of its own colour. */
export function CategoryIconTile({ icon, color, size = 38 }: { icon?: string; color: string; size?: number }) {
  const Icon = CATEGORY_ICON_MAP[icon ?? ''] ?? Tag
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: size * 0.32, background: `color-mix(in srgb, ${color} 15%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <Icon size={Math.round(size * 0.48)} color={color} strokeWidth={1.8} />
    </span>
  )
}
