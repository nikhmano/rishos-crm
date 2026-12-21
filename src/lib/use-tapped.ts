"use client";

import { useState } from "react";

const SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;
const NONE = { duration: 0 } as const;

/**
 * For a highlight that slides between choices (Motion layoutId). It sits
 * still when the page opens and only slides once someone taps a choice.
 */
export function useTapped() {
  const [tapped, setTapped] = useState(false);
  return {
    slide: tapped ? SPRING : NONE,
    tap: () => setTapped(true),
  };
}
