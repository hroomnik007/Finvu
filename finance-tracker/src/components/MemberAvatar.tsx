import { isPhotoUrl, avatarSrc, monogramGradientFor } from '../utils/avatar'
import { usePersonColors } from '../hooks/usePersonColors'

interface MemberAvatarProps {
  userId: string
  userName: string
  size?: number
  avatarUrl?: string | null
}

export function MemberAvatar({ userId, userName, size = 24, avatarUrl }: MemberAvatarProps) {
  const { colorOf } = usePersonColors()
  const { from, to } = colorOf(userId)
  const initials = userName.charAt(0).toUpperCase()

  if (isPhotoUrl(avatarUrl)) {
    return (
      <img
        src={avatarSrc(avatarUrl)}
        alt={userName}
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: 0,
        }}
      />
    )
  }

  const monogram = monogramGradientFor(avatarUrl)
  if (monogram) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          background: `linear-gradient(135deg,${monogram[0]},${monogram[1]})`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: size * 0.42,
          fontWeight: 700,
          color: 'white',
          flexShrink: 0,
        }}
      >
        {initials}
      </div>
    )
  }

  if (avatarUrl) {
    // Emoji avatar
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          background: 'var(--bg3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: size * 0.56,
          lineHeight: 1,
          flexShrink: 0,
        }}
      >
        {avatarUrl}
      </div>
    )
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: `linear-gradient(135deg, ${from}, ${to})`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.42,
        fontWeight: 700,
        color: 'white',
        flexShrink: 0,
      }}
    >
      {initials}
    </div>
  )
}
