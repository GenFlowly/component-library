import {
  NodeCatalogEntry,
  NodeConfigField,
  NodeConfigFieldOption,
  NodeTypeInfo,
} from './types';

/**
 * The step settings' catalog entry: the step's preset (with its type's kind
 * when the preset has none), else one built from its type info, so bare
 * types dropped from the palette get the instruction picker and the rest.
 */
export function settingsCatalogEntry(
  nodeType: string,
  nodeCatalog: NodeCatalogEntry[],
  info: NodeTypeInfo | undefined
): NodeCatalogEntry | undefined {
  const entry = nodeCatalog.find(c => c.nodeType === nodeType);
  if (entry) {
    return !entry.kind && info?.kind ? { ...entry, kind: info.kind } : entry;
  }
  return info
    ? {
        nodeType: info.nodeType,
        label: info.label,
        kind: info.kind,
        defaultConfig: info.defaultConfig ?? '{}',
        hasPrompt: info.hasPrompt ?? false,
      }
    : undefined;
}

/** The config keys the step settings edit with dedicated inputs. */
export function settingsConfigFields(
  nodeType: string,
  nodeCatalog: NodeCatalogEntry[],
  info: NodeTypeInfo | undefined
): NodeConfigField[] | undefined {
  return (
    nodeCatalog.find(c => c.nodeType === nodeType)?.configFields ??
    info?.configFields
  );
}

/**
 * A field as it reads for this config: its variant for the value its
 * `variants.key` has, laid over the field, else the field itself.
 */
export function configFieldFor(
  field: NodeConfigField,
  config: Record<string, unknown>
): NodeConfigField {
  if (!field.variants) return field;
  const value = config[field.variants.key];
  const variant =
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(field.variants.byValue, value)
      ? field.variants.byValue[value]
      : undefined;
  return variant ? { ...field, ...variant } : field;
}

/**
 * A saved select value split into the value and its suffix: the last word
 * when it is one of the field's suffix options and something comes before it
 * (the way the Mac app's Codex adapter reads "gpt-6.2-sol low"). A field
 * without a suffix, or a value without one, reads whole.
 */
export function splitFieldSuffix(
  saved: string,
  suffix: NodeConfigField['suffix']
): { value: string; suffix: string } {
  const words = saved.trim().split(/\s+/).filter(Boolean);
  const last = words[words.length - 1];
  if (
    suffix &&
    words.length > 1 &&
    suffix.options.some(option => option.value === last)
  ) {
    return { value: words.slice(0, -1).join(' '), suffix: last };
  }
  return { value: words.join(' '), suffix: '' };
}

/** A line of a family picker: a family with its choices, or a choice that has none. */
export type FieldFamilyEntry =
  | { family: string; options: NodeConfigFieldOption[] }
  | { option: NodeConfigFieldOption };

/**
 * A select's options as its family picker lists them: each family once, where
 * its first choice is, holding its choices in their order; a choice without a
 * family where it is.
 */
export function fieldFamilies(
  options: NodeConfigFieldOption[] = []
): FieldFamilyEntry[] {
  const entries: FieldFamilyEntry[] = [];
  const families = new Map<string, NodeConfigFieldOption[]>();
  options.forEach(option => {
    if (!option.family) {
      entries.push({ option });
      return;
    }
    const members = families.get(option.family);
    if (members) {
      members.push(option);
      return;
    }
    const created = [option];
    families.set(option.family, created);
    entries.push({ family: option.family, options: created });
  });
  return entries;
}
