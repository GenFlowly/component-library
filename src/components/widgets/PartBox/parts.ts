/**
 * Who a part belongs to, from the reader's side: their own, shared with them
 * by name, or public (the Library).
 */
export type PartVisibility = 'yours' | 'shared' | 'public';

/** A part as the picker lists it and a part box names it. */
export interface PartSummary {
  id: string;
  name: string;
  creatorName: string;
  visibility: PartVisibility;
  /** The part's latest version; null when the reader can't know it. */
  latestVersion: number | null;
}

export interface PartOwnerLabels {
  yours: string;
  /** "by maria", for a part someone else made. */
  byCreator: (creatorName: string) => string;
  shared: string;
  public: string;
}

export const DEFAULT_PART_OWNER_LABELS: PartOwnerLabels = {
  yours: 'yours',
  byCreator: creatorName => `by ${creatorName}`,
  shared: 'shared',
  public: 'public',
};

/** "yours", "by alex · shared" or "by maria · public". */
export function partOwnerText(
  part: Pick<PartSummary, 'creatorName' | 'visibility'>,
  labels: PartOwnerLabels
): string {
  if (part.visibility === 'yours') return labels.yours;
  return `${labels.byCreator(part.creatorName)} · ${labels[part.visibility]}`;
}
