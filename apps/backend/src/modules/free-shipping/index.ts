import { Module } from "@medusajs/framework/utils"
import FreeShippingModuleService from "./service"

export const FREE_SHIPPING_MODULE = "free_shipping"

export default Module(FREE_SHIPPING_MODULE, {
  service: FreeShippingModuleService,
})
