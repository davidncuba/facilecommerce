import { createServer, type IncomingMessage, type Server } from "http"

/** O corpo do `SendEmail` da API v2 do SES, como o SDK manda. */
export type SesEmail = {
  FromEmailAddress: string
  Destination: { ToAddresses: string[] }
  ConfigurationSetName?: string
  Content: {
    Simple: {
      Subject: { Data: string }
      Body: { Html: { Data: string }; Text?: { Data: string } }
    }
  }
}

/** Erros que o SES devolve e que os testes programam por destinatário. */
export type SesFailure = "MessageRejected" | "TooManyRequestsException"

const FAILURE_STATUS: Record<SesFailure, number> = {
  MessageRejected: 400,
  TooManyRequestsException: 429,
}

export const FAKE_SES_PORT = 9878
const CONTROL = "/__fake"
const BASE_URL = `http://127.0.0.1:${FAKE_SES_PORT}`

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let raw = ""
    req.on("data", (chunk) => (raw += chunk))
    req.on("end", () => resolve(raw))
  })

/**
 * O SES de mentira, em `SES_ENDPOINT`: aceita `POST /v2/email/outbound-emails`,
 * guarda os corpos e devolve um `MessageId`, ou o erro programado para o
 * destinatário. Sobe uma vez para a suíte http inteira (`global-setup.js`),
 * para todo pedido dos specs ter para onde mandar os e-mails; os specs o
 * controlam pelo `fakeSes` abaixo, em `/__fake/*`.
 */
export class FakeSesServer {
  private emails: SesEmail[] = []
  private failures = new Map<string, SesFailure>()
  private server?: Server
  private seq = 0

  async start(): Promise<void> {
    this.server = createServer(async (req, res) => {
      const raw = await readBody(req)
      const path = (req.url ?? "").split("?")[0]
      const send = (
        status: number,
        data: unknown,
        headers: Record<string, string> = {}
      ) => {
        res.writeHead(status, { "Content-Type": "application/json", ...headers })
        res.end(JSON.stringify(data))
      }

      if (path === `${CONTROL}/emails` && req.method === "GET") {
        return send(200, this.emails)
      }
      if (path === `${CONTROL}/reset` && req.method === "POST") {
        this.emails = []
        this.failures.clear()
        return send(200, {})
      }
      if (path === `${CONTROL}/failures` && req.method === "POST") {
        const { to, error } = JSON.parse(raw) as { to: string; error: SesFailure }
        this.failures.set(to.toLowerCase(), error)
        return send(200, {})
      }

      if (path !== "/v2/email/outbound-emails" || req.method !== "POST") {
        return send(404, { message: "not found" })
      }
      const email = JSON.parse(raw) as SesEmail
      const failure = email.Destination.ToAddresses.map((to) =>
        this.failures.get(to.toLowerCase())
      ).find(Boolean)
      if (failure) {
        // Como o SES: o tipo do erro no cabeçalho e a mensagem no corpo.
        return send(
          FAILURE_STATUS[failure],
          { message: `${failure} (fake)` },
          { "x-amzn-ErrorType": failure }
        )
      }
      this.emails.push(email)
      return send(200, { MessageId: `fake-ses-${++this.seq}` })
    })
    await new Promise<void>((resolve) =>
      this.server!.listen(FAKE_SES_PORT, "127.0.0.1", resolve)
    )
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve()
    )
  }
}

const control = async (path: string, body?: unknown) => {
  const res = await fetch(`${BASE_URL}${CONTROL}${path}`, {
    method: body === undefined ? "GET" : "POST",
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  if (!res.ok) {
    throw new Error(`SES falso: ${path} respondeu ${res.status}`)
  }
  return res.json()
}

/** O lado dos specs: o que o SES falso recebeu, e o erro por destinatário. */
export const fakeSes = {
  emails: (): Promise<SesEmail[]> => control("/emails"),
  reset: (): Promise<void> => control("/reset", {}),
  /** O SES recusa todo e-mail para `to` com `error`, até o próximo `reset`. */
  failFor: (to: string, error: SesFailure): Promise<void> =>
    control("/failures", { to, error }),
}

export const subjectOf = (email: SesEmail) => email.Content.Simple.Subject.Data
export const htmlOf = (email: SesEmail) => email.Content.Simple.Body.Html.Data
export const textOf = (email: SesEmail) =>
  email.Content.Simple.Body.Text?.Data ?? ""
export const toOf = (email: SesEmail) => email.Destination.ToAddresses
