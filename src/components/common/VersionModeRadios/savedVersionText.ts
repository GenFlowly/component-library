/** What a view knows of a saved, versioned item's text. */
export interface SavedVersionTexts {
  /** The latest version's full text. */
  text?: string;
  /** The start of the latest version's text, when the full text isn't known. */
  preview?: string;
  /** Each known version's full text, by version number. */
  versionTexts?: Record<number, string>;
}

/**
 * The text of the version a reference runs on: the pinned version's, or the
 * latest one's when it follows the latest (or pins the latest). Undefined
 * when that version's text isn't known.
 */
export function savedVersionText(
  saved: SavedVersionTexts | undefined,
  latestVersion: number | null | undefined,
  pinned: number | null
): string | undefined {
  if (!saved) return undefined;
  if (pinned !== null && pinned !== latestVersion)
    return saved.versionTexts?.[pinned];
  return saved.text ?? saved.preview;
}
