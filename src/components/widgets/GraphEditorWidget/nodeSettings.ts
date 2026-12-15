import { NodeCatalogEntry, NodeConfigField, NodeTypeInfo } from './types';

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
