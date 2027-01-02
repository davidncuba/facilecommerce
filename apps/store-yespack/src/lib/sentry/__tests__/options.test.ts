import { describe, expect, it } from "vitest"
import { sentryOptions } from "../options"

describe("sentryOptions", () => {
  it("sem DSN o Sentry fica desligado", () => {
    expect(sentryOptions(undefined, undefined)).toBeNull()
    expect(sentryOptions(" ", "production")).toBeNull()
  })

  it("só erros, sem dados pessoais, em homolog se o ambiente não vier", () => {
    const options = sentryOptions("https://k@o1.ingest.sentry.io/2", undefined)
    expect(options).toMatchObject({
      dsn: "https://k@o1.ingest.sentry.io/2",
      environment: "homolog",
      tracesSampleRate: 0,
      tracePropagationTargets: [],
      dataCollection: expect.objectContaining({
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        urlQueryParams: false,
      }),
    })
    expect(sentryOptions("https://k@o1.ingest.sentry.io/2", "production")?.environment).toBe(
      "production"
    )
  })

  it("limpa o evento antes do envio", () => {
    const options = sentryOptions("https://k@o1.ingest.sentry.io/2", undefined)!
    const event = options.beforeSend({
      user: { email: "joao@ex.com" },
      request: { url: "https://loja.test/checkout?email=joao@ex.com" },
      exception: { values: [{ type: "Error", value: "CPF 123.456.789-09" }] },
    })
    expect(JSON.stringify(event)).not.toMatch(/joao@ex\.com|123\.456\.789-09/)
  })

  it("não liga o tracing do navegador nem o replay", () => {
    const options = sentryOptions("https://k@o1.ingest.sentry.io/2", undefined)!
    const defaults = [{ name: "BrowserTracing" }, { name: "Replay" }, { name: "Dedupe" }]
    expect(options.integrations(defaults).map((i) => i.name)).toEqual(["Dedupe"])
  })
})
