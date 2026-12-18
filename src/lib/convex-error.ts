import { ConvexError } from "convex/values";

/** The sentence to show for a failed save. Our own errors carry a readable message. */
export function errorText(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "string") return e.data;
  return "Something went wrong. Try again.";
}
