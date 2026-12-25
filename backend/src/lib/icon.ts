import { z } from "zod";

// Clients look icons up in a map, so a name every object inherits ("constructor")
// would come back as a function and break the page of whoever sees the item.
const isInheritedKey = (icon: string) => icon in Object.prototype;

export const iconSchema = z.string().max(50).refine((v) => !isInheritedKey(v), "Invalid icon");

/** For restored files: such an icon is dropped instead of refusing the whole backup. */
export const restoredIconSchema = z.string().max(50).nullable().transform((v) => (v !== null && isInheritedKey(v) ? null : v));
