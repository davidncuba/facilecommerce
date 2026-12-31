import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2"
import SesNotificationService, { SesSendError } from "../service"

const options = {
  from: "pedidos@yespack.com.br",
  region: "us-east-1",
  configurationSet: "yespack",
}
const notification = {
  to: "cliente@exemplo.com.br",
  channel: "email",
  template: "order_confirmed",
  content: { subject: "Assunto", html: "<p>Oi</p>", text: "Oi" },
}
const provider = () => new SesNotificationService({}, options)

let send: jest.SpyInstance
beforeEach(() => {
  send = jest
    .spyOn(SESv2Client.prototype, "send")
    .mockImplementation(async () => ({ MessageId: "msg-1" }))
})
afterEach(() => jest.restoreAllMocks())

/** Como o SDK entrega: `name` e, quando houve resposta, o status HTTP. */
const sdkError = (name: string, status?: number) =>
  Object.assign(new Error(`falha com ${notification.to}`), {
    name,
    ...(status ? { $metadata: { httpStatusCode: status } } : {}),
  })

const failure = async (error: Error): Promise<SesSendError> => {
  send.mockImplementation(async () => {
    throw error
  })
  return provider()
    .send(notification)
    .then(
      () => {
        throw new Error("deveria ter falhado")
      },
      (e) => e
    )
}

it("envia com From, Destination, Subject, Html, Text e ConfigurationSetName", async () => {
  await provider().send(notification)

  const command = send.mock.calls[0][0]
  expect(command).toBeInstanceOf(SendEmailCommand)
  expect(command.input).toEqual({
    FromEmailAddress: "Yespack <pedidos@yespack.com.br>",
    Destination: { ToAddresses: ["cliente@exemplo.com.br"] },
    ConfigurationSetName: "yespack",
    Content: {
      Simple: {
        Subject: { Data: "Assunto", Charset: "UTF-8" },
        Body: {
          Html: { Data: "<p>Oi</p>", Charset: "UTF-8" },
          Text: { Data: "Oi", Charset: "UTF-8" },
        },
      },
    },
  })
})

it("devolve o MessageId como id", async () =>
  expect(await provider().send(notification)).toEqual({ id: "msg-1" }))

it("limite de envio (TooManyRequestsException, LimitExceededException) e erro de rede são retryable", async () => {
  for (const error of [
    sdkError("TooManyRequestsException", 429),
    sdkError("LimitExceededException", 400),
    sdkError("InternalFailure", 500),
    sdkError("TimeoutError"),
    Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
  ]) {
    const result = await failure(error)
    expect(result).toBeInstanceOf(SesSendError)
    expect(result.retryable).toBe(true)
  }
})

it("MessageRejected, MailFromDomainNotVerifiedException e destinatário suprimido não são retryable", async () => {
  const rejected = "O SES recusou o e-mail: endereço inválido ou bloqueado."
  for (const [name, reason] of [
    ["MessageRejected", rejected],
    // O SES recusa o destinatário suprimido com um destes dois.
    ["BadRequestException", rejected],
    [
      "MailFromDomainNotVerifiedException",
      "O SES recusou o e-mail: o domínio de envio não está verificado.",
    ],
    ["AccountSuspendedException", "O SES recusou o e-mail (AccountSuspendedException)."],
  ]) {
    const result = await failure(sdkError(name, 400))
    expect(result).toBeInstanceOf(SesSendError)
    expect(result).toMatchObject({ retryable: false, reason, message: reason })
  }
})

it("o erro não carrega o endereço do destinatário", async () => {
  const result = await failure(sdkError("MessageRejected", 400))
  expect(`${result.message} ${result.reason} ${result.stack}`).not.toContain(notification.to)
})

it("sem content.subject ou content.html lança erro não retryable", async () => {
  for (const content of [undefined, { html: "<p>Oi</p>" }, { subject: "Assunto" }]) {
    await expect(
      provider().send({ ...notification, content: content as never })
    ).rejects.toMatchObject({ name: "SesSendError", retryable: false })
  }
  expect(send).not.toHaveBeenCalled()
})

it("com endpoint, o cliente do SES aponta para ele", async () => {
  await new SesNotificationService({}, { ...options, endpoint: "http://127.0.0.1:9878" }).send(notification)

  const client = send.mock.contexts[0] as SESv2Client
  expect(await client.config.endpoint?.()).toMatchObject({ hostname: "127.0.0.1", port: 9878 })
  expect(await client.config.region()).toBe("us-east-1")
})
