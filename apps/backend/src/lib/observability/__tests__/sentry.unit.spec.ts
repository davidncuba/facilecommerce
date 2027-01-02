import * as Sentry from "@sentry/node"
import { scrubBreadcrumb, scrubEvent } from "@facilecommerce/observability"
import { initSentry } from "../sentry"

jest.mock("@sentry/node", () => ({ init: jest.fn() }))
const init = Sentry.init as jest.Mock

describe("initSentry", () => {
  beforeEach(() => init.mockClear())

  it("sem DSN não liga o Sentry", () => {
    expect(initSentry(null)).toBe(false)
    expect(init).not.toHaveBeenCalled()
  })

  it("só erros, sem dados pessoais e sem cabeçalhos de trace nas chamadas externas", () => {
    expect(initSentry({ dsn: "https://public@sentry.invalid/1", environment: "homolog" })).toBe(true)
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: "https://public@sentry.invalid/1",
        environment: "homolog",
        tracesSampleRate: 0,
        tracePropagationTargets: [],
        includeLocalVariables: false,
        beforeSend: scrubEvent,
        beforeBreadcrumb: scrubBreadcrumb,
        dataCollection: expect.objectContaining({
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          urlQueryParams: false,
          hostName: false,
          stackFrameVariables: false,
        }),
      })
    )
  })
})
