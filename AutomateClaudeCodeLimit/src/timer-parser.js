/**
 * Parses the reset timer text from claude.ai/settings/usage.
 * Examples: "Resets in 3 hr 56 min", "Resets in 59 min", "Resets in 0 hr 5 min"
 * Returns milliseconds remaining, or null if text is unrecognized.
 */
export function parseResetTimer(text) {
  // Match "Resets in X hr Y min"
  const hrMinMatch = text.match(/Resets in (\d+)\s*hr\s+(\d+)\s*min/);
  if (hrMinMatch) {
    const hours = parseInt(hrMinMatch[1], 10);
    const minutes = parseInt(hrMinMatch[2], 10);
    return (hours * 60 + minutes) * 60 * 1000;
  }

  // Match "Resets in Y min" (no hours)
  const minMatch = text.match(/Resets in (\d+)\s*min/);
  if (minMatch) {
    const minutes = parseInt(minMatch[1], 10);
    return minutes * 60 * 1000;
  }

  return null;
}
