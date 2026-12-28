import { Module } from "@medusajs/framework/utils"
import ProductSpecsModuleService from "./service"

export const PRODUCT_SPECS_MODULE = "productSpecs"

export default Module(PRODUCT_SPECS_MODULE, {
  service: ProductSpecsModuleService,
})
