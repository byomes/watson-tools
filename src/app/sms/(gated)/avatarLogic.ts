// Avatar rules copied from the iPhone app (SmsPresentation.swift, SmsAvatar, and
// WatsonSMSApp.swift, SmsAvatarView) so a contact gets the same initials and the
// same color on the web as on the phone.

// iOS system colors the app cycles through, light and dark variants.
export const AVATAR_COLORS = {
  light: ['#5856D6', '#30B0C7', '#FF9500', '#AF52DE', '#34C759', '#FF2D55'],
  dark: ['#5E5CE6', '#40C8E0', '#FF9F0A', '#BF5AF2', '#30D158', '#FF375F'],
} as const

// First letter of the first two words; words split on whitespace or "&".
export function avatarInitials(name: string): string {
  const words = name.split(/[\s&]+/).filter((word) => word.length > 0)
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase()
}

// FNV-1a 64-bit hash of the UTF-8 bytes, modulo 6, exactly as the Swift code does it.
export function avatarColorIndex(name: string): number {
  const FNV_OFFSET = BigInt('14695981039346656037')
  const FNV_PRIME = BigInt('1099511628211')
  const mask = (BigInt(1) << BigInt(64)) - BigInt(1)
  let hash = FNV_OFFSET
  for (const byte of new TextEncoder().encode(name)) {
    hash = ((hash ^ BigInt(byte)) * FNV_PRIME) & mask
  }
  return Number(hash % BigInt(6))
}
