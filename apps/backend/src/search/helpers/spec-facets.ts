import { specFields } from "../../lib/product-specs/load";
import {
  AttrRef,
  resolveVariantSpec,
  toSpecFields,
} from "../../lib/product-specs/resolve";

const ATTRIBUTE_FACETS = ["material", "color", "window_type"] as const;

type AttributeRecord = AttrRef & { status?: string | null };

/** A product or variant spec as `query.graph` reads it (see `SPEC_GRAPH_FIELDS`). */
export type SpecRecord = Partial<
  Record<(typeof ATTRIBUTE_FACETS)[number], AttributeRecord | null>
> & {
  assembled_length_cm?: number | null;
  assembled_width_cm?: number | null;
  assembled_height_cm?: number | null;
};

export type SpecFacetsRow = {
  product_spec?: SpecRecord | null;
  variants?: ({ variant_spec?: SpecRecord | null } | null)[] | null;
};

export type SpecFacets = {
  material: string[];
  color: string[];
  window_type: string[];
  size: string[];
  spec_labels: string;
};

export const SPEC_GRAPH_FIELDS = [
  ...specFields("product_spec"),
  ...specFields("variants.variant_spec"),
];

/** At most two decimals (the specs are stored that way), no trailing zeros. */
const formatMeasure = (value: number) => String(Number(value.toFixed(2)));

/** Attributes awaiting review are kept out of the index. */
function reviewIds(records: (SpecRecord | null | undefined)[]): Set<string> {
  const ids = new Set<string>();
  for (const record of records) {
    for (const field of ATTRIBUTE_FACETS) {
      const value = record?.[field];
      if (value?.status === "review") {
        ids.add(value.id);
      }
    }
  }
  return ids;
}

/**
 * The technical data of every variant (its own value, or the product's), as
 * attribute slugs and `LxWxH` size keys, without repeats.
 */
export function toSpecFacets(row: SpecFacetsRow): SpecFacets {
  const variantSpecs = (row.variants ?? []).map(
    (variant) => variant?.variant_spec ?? null,
  );
  const ignored = reviewIds([row.product_spec, ...variantSpecs]);
  const productSpec = toSpecFields(row.product_spec);

  const attributes = Object.fromEntries(
    ATTRIBUTE_FACETS.map((field) => [field, new Map<string, string>()]),
  ) as Record<(typeof ATTRIBUTE_FACETS)[number], Map<string, string>>;
  const sizes = new Set<string>();

  for (const variantSpec of variantSpecs) {
    const resolved = resolveVariantSpec(productSpec, toSpecFields(variantSpec));

    for (const field of ATTRIBUTE_FACETS) {
      const value = resolved[field];
      if (value && !ignored.has(value.id)) {
        attributes[field].set(value.slug, value.label);
      }
    }

    const measures = [
      resolved.assembled_length_cm,
      resolved.assembled_width_cm,
      resolved.assembled_height_cm,
    ];
    if (measures.every((measure) => measure != null)) {
      sizes.add(measures.map((measure) => formatMeasure(measure!)).join("x"));
    }
  }

  return {
    material: [...attributes.material.keys()],
    color: [...attributes.color.keys()],
    window_type: [...attributes.window_type.keys()],
    size: [...sizes],
    spec_labels: ATTRIBUTE_FACETS.flatMap((field) => [
      ...attributes[field].values(),
    ]).join(" "),
  };
}
