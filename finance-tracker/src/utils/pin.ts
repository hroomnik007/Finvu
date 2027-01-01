import type { AuthUser } from '../types'

/** Digits of every newly set PIN. */
export const PIN_LENGTH = 6
/** Digits of a PIN set before that; it works until it is replaced. */
export const LEGACY_PIN_LENGTH = 4

/** How many digits the account's current PIN has. */
export const currentPinLength = (user: Pick<AuthUser, 'pin_length'> | null | undefined): number =>
  user?.pin_length ?? LEGACY_PIN_LENGTH
