import { defineLink } from "@medusajs/framework/utils"
import ProductModule from "@medusajs/medusa/product"
import WholesaleModule from "../modules/wholesale"

// Link somente leitura pelo campo `variant_id` da sobrescrita: permite
// `query.graph` de `wholesale_override` com `product_variant.*`, sem tabela de link.
export default defineLink(
  {
    linkable: WholesaleModule.linkable.wholesaleOverride,
    field: "variant_id",
  },
  ProductModule.linkable.productVariant,
  { readOnly: true }
)
