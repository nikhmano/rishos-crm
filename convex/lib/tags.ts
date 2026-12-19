import { ConvexError } from "convex/values";

/** "  Regular " -> "regular". Throws on empty or silly tags. */
export function cleanTag(raw: string): string {
  const tag = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!tag) throw new ConvexError("A tag can't be empty.");
  if (tag.length > 30) throw new ConvexError("Keep a tag under 30 letters.");
  return tag;
}

/** Cleaned, without repeats, in the order given. */
export function cleanTags(raw: string[]): string[] {
  const out: string[] = [];
  for (const t of raw) {
    const tag = cleanTag(t);
    if (!out.includes(tag)) out.push(tag);
  }
  if (out.length > 20) throw new ConvexError("That's too many tags for one owner.");
  return out;
}
