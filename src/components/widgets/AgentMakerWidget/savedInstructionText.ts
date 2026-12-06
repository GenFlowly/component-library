/** What the editor knows of a saved instruction's text. */
export interface SavedInstructionTexts {
  /** The latest version's full text. */
  text?: string;
  /** The start of the latest version's text, when the full text isn't known. */
  preview?: string;
  /** Each known version's full text, by version number. */
  versionTexts?: Record<number, string>;
}

/**
 * The text a step with this saved instruction runs on: the pinned version's,
 * or the latest one's. Undefined when that version's text isn't known.
 */
export function savedInstructionText(
  saved: SavedInstructionTexts | undefined,
  latestVersion: number | undefined,
  pinned: number | null
): string | undefined {
  if (!saved) return undefined;
  if (pinned !== null && pinned !== latestVersion)
    return saved.versionTexts?.[pinned];
  return saved.text ?? saved.preview;
}
