import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"

// Uma loja em produção sem o recurso `email` (STORE_FEATURES sem email).
const PRODUCTION_WITHOUT_EMAIL = {
  NODE_ENV: "production",
  STORE_FEATURES: "",
  REDIS_URL: "redis://r:6379/0",
  JWT_SECRET: "j".repeat(32),
  COOKIE_SECRET: "c".repeat(32),
  STORE_SERVER_SECRET: "s".repeat(32),
  STORE_CORS: "https://loja.example",
  ADMIN_CORS: "https://admin.loja.example",
  AUTH_CORS: "https://loja.example",
}
const EMAIL_KEYS = [
  "EMAIL_FROM",
  "EMAIL_OWNER_TO",
  "SES_REGION",
  "SES_CONFIGURATION_SET",
  "SES_ENDPOINT",
  "ADMIN_PUBLIC_URL",
  "BACKEND_PUBLIC_URL",
  "MERCADOPAGO_ACCESS_TOKEN",
  "MERCADOPAGO_WEBHOOK_SECRET",
  "MERCADOPAGO_API_URL",
  "STORE_PUBLIC_URL",
]

describe("sendOrderEmail numa loja em produção sem e-mail", () => {
  const saved = { ...process.env }
  let sendOrderEmail: typeof import("../send-order-email").sendOrderEmail

  beforeAll(() => {
    for (const key of EMAIL_KEYS) delete process.env[key]
    Object.assign(process.env, PRODUCTION_WITHOUT_EMAIL)
    jest.isolateModules(() => {
      sendOrderEmail = require("../send-order-email").sendOrderEmail
    })
  })

  afterAll(() => {
    process.env = saved
  })

  it("pula sem gravar nada e sem dado pessoal no log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
    const resolved: string[] = []
    const container = {
      resolve: (key: string) => {
        resolved.push(key)
        if (key === ContainerRegistrationKeys.LOGGER) return logger
        throw new Error(`não devia resolver ${key}`)
      },
    } as unknown as MedusaContainer

    const result = await sendOrderEmail(container, {
      kind: "order_confirmed",
      orderId: "order_01TESTE",
    })

    // Sem notificação `success`: ligar o SES depois não pula o e-mail.
    expect(result.status).toBe("skipped")
    expect(resolved).toEqual([ContainerRegistrationKeys.LOGGER])
    expect(logger.error).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledWith(
      "E-mail order_confirmed: não enviado no pedido order_01TESTE, a loja está sem e-mail"
    )
  })
})
