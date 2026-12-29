import { Module } from "@medusajs/framework/utils"
import PaymentIncidentsModuleService from "./service"

export const PAYMENT_INCIDENTS_MODULE = "payment_incidents"

export default Module(PAYMENT_INCIDENTS_MODULE, {
  service: PaymentIncidentsModuleService,
})
