// A new PIN has 6 digits. Older ones have 4 and work until their owner replaces
// them: the app asks for that right after unlocking with one.
export const LEGACY_PIN_LENGTH = 4;

export const isNewPin = (v: unknown): v is string => typeof v === "string" && /^\d{6}$/.test(v);
export const isPin = (v: unknown): v is string => isNewPin(v) || (typeof v === "string" && /^\d{4}$/.test(v));
