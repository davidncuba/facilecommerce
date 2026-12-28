import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  deleteProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { MedusaContainer } from "@medusajs/framework/types"
import { PRODUCT_SPECS_MODULE } from "../../src/modules/product-specs"
import ProductSpecsModuleService from "../../src/modules/product-specs/service"

jest.setTimeout(120_000)

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    const specs = () =>
      getContainer().resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)

    const createProduct = async (container: MedusaContainer) => {
      const { result: [product] } = await createProductsWorkflow(container).run({
        input: {
          products: [
            {
              title: "[FICTÍCIO] Caixa",
              options: [{ title: "Tamanho", values: ["P"] }],
              variants: [{ title: "P", options: { Tamanho: "P" }, prices: [] }],
            },
          ],
        },
      })
      return product
    }

    it("gera o slug do atributo a partir do rótulo", async () => {
      const value = await specs().createAttributeValues({ kind: "material", label: "Kraft" })
      expect(value).toMatchObject({ slug: "kraft", status: "active" })

      const renamed = await specs().updateAttributeValues({ id: value.id, label: "Papel Cartão" })
      expect(renamed).toMatchObject({ slug: "papel-cartao" })
    })

    it("deriva o slug na atualização por selector e recusa slug avulso", async () => {
      const value = await specs().createAttributeValues({ kind: "material", label: "Kraft" })

      await specs().updateAttributeValues({
        selector: { kind: "material" },
        data: { label: "Papel Cartão" },
      })
      expect(await specs().retrieveAttributeValue(value.id)).toMatchObject({
        slug: "papel-cartao",
      })

      await expect(
        specs().updateAttributeValues({ id: value.id, slug: "qualquer" })
      ).rejects.toThrow("slug")
      await expect(
        specs().updateAttributeValues({
          selector: { id: value.id },
          data: { slug: "qualquer" },
        })
      ).rejects.toThrow("slug")
      expect(await specs().retrieveAttributeValue(value.id)).toMatchObject({
        slug: "papel-cartao",
      })
    })

    it("recusa o mesmo kind e slug, mas aceita o slug em outro kind", async () => {
      await specs().createAttributeValues({ kind: "material", label: "Kraft" })
      await expect(
        specs().createAttributeValues({ kind: "material", label: "KRAFT" })
      ).rejects.toThrow()
      await expect(
        specs().createAttributeValues({ kind: "color", label: "Kraft" })
      ).resolves.toMatchObject({ slug: "kraft" })
    })

    it("liga as especificações ao produto e à variante e lê por query.graph", async () => {
      const container = getContainer()
      const product = await createProduct(container)
      const variantId = product.variants[0].id
      const [material, color] = await specs().createAttributeValues([
        { kind: "material", label: "Kraft" },
        { kind: "color", label: "Branco" },
      ])
      const productSpec = await specs().createProductSpecs({
        color_id: color.id,
        min_quantity: 10,
        step_quantity: 5,
      })
      const variantSpec = await specs().createVariantSpecs({
        material_id: material.id,
        assembled_length_cm: 10.1,
        assembled_width_cm: 1234.56,
      })
      const link = container.resolve(ContainerRegistrationKeys.LINK)
      await link.create([
        {
          [Modules.PRODUCT]: { product_id: product.id },
          [PRODUCT_SPECS_MODULE]: { product_spec_id: productSpec.id },
        },
        {
          [Modules.PRODUCT]: { product_variant_id: variantId },
          [PRODUCT_SPECS_MODULE]: { variant_spec_id: variantSpec.id },
        },
      ])

      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: [variant] } = await query.graph({
        entity: "product_variant",
        fields: ["variant_spec.*", "variant_spec.material.*"],
        filters: { id: variantId },
      })
      const linked = (variant as any).variant_spec
      expect(linked.material).toMatchObject({ label: "Kraft", slug: "kraft" })
      expect(linked.assembled_length_cm).toBe(10.1)
      expect(linked.assembled_width_cm).toBe(1234.56)
      expect(linked.min_quantity).toBeNull()

      const { data: [found] } = await query.graph({
        entity: "product",
        fields: ["product_spec.*", "product_spec.color.*"],
        filters: { id: product.id },
      })
      expect((found as any).product_spec).toMatchObject({
        min_quantity: 10,
        step_quantity: 5,
        color: { slug: "branco" },
      })

      // Excluir o produto exclui as especificações ligadas.
      await deleteProductsWorkflow(container).run({ input: { ids: [product.id] } })
      expect(await specs().listProductSpecs({ id: productSpec.id })).toHaveLength(0)
      expect(await specs().listVariantSpecs({ id: variantSpec.id })).toHaveLength(0)
      expect(await specs().listAttributeValues()).toHaveLength(2)
    })
  },
})
