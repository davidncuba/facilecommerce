import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2"
import SesNotificationService, {
  isRetryableSesFailure,
  SesSendError,
  sesFailureReason,
} from "../service"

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

it("MessageRejected, BadRequestException, MailFromDomainNotVerifiedException e outros não são retryable, com o nome do erro", async () => {
  for (const [name, reason] of [
    ["MessageRejected", "O SES recusou o e-mail: endereço inválido ou bloqueado. (MessageRejected)"],
    // O SES também recusa assim o destinatário suprimido, mas não só ele.
    ["BadRequestException", "O SES recusou o pedido de envio. (BadRequestException)"],
    [
      "MailFromDomainNotVerifiedException",
      "O SES recusou o e-mail: o domínio de envio não está verificado. (MailFromDomainNotVerifiedException)",
    ],
    ["AccountSuspendedException", "O SES recusou o e-mail. (AccountSuspendedException)"],
  ]) {
    const result = await failure(sdkError(name, 400))
    expect(result).toBeInstanceOf(SesSendError)
    expect(result).toMatchObject({ retryable: false, reason, message: reason })
  }
})

it("a razão retryable leva o nome do erro do SDK, nunca a mensagem", async () => {
  const result = await failure(sdkError("TooManyRequestsException", 429))
  expect(result.reason).toBe(
    "O limite de envio do SES foi atingido. Tente de novo em instantes. (TooManyRequestsException)"
  )
  expect(result.reason).not.toContain("falha com")
})

it("isRetryableSesFailure reconhece a razão retryable dentro da mensagem do Notification Module", async () => {
  for (const [error, retryable] of [
    [sdkError("TooManyRequestsException", 429), true],
    [sdkError("InternalFailure", 500), true],
    [sdkError("TimeoutError"), true],
    [sdkError("MessageRejected", 400), false],
    [sdkError("BadRequestException", 400), false],
  ] as const) {
    const { message } = await failure(error)
    // Como o módulo repassa: só a mensagem, depois de um prefixo.
    expect(isRetryableSesFailure(`Failed to send notification with id noti_1:\n${message}`)).toBe(retryable)
  }
  expect(isRetryableSesFailure("qualquer outra coisa")).toBe(false)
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

it("o cliente do SES tem tempo-limite de conexão e de resposta", async () => {
  await provider().send(notification)

  const client = send.mock.contexts[0] as SESv2Client
  const handler = client.config.requestHandler as unknown as {
    configProvider: Promise<{
      connectionTimeout?: number
      requestTimeout?: number
      throwOnRequestTimeout?: boolean
    }>
  }
  expect(await handler.configProvider).toMatchObject({
    connectionTimeout: 5_000,
    requestTimeout: 10_000,
    // Sem isto, o SDK só avisa no log e a chamada continua pendurada.
    throwOnRequestTimeout: true,
  })
})

it("o SDK tenta o envio até 3 vezes", async () => {
  await provider().send(notification)

  const client = send.mock.contexts[0] as SESv2Client
  expect(await client.config.maxAttempts()).toBe(3)
})

it("sesFailureReason tira a razão do SES da mensagem do Notification Module; outra falha dá null", async () => {
  const { message } = await failure(sdkError("MessageRejected", 400))
  expect(sesFailureReason(`Failed to send notification with id noti_1:\n${message}`)).toBe(message)
  expect(sesFailureReason("Failed to send notification with id noti_1:\nconnect ECONNREFUSED")).toBeNull()
})
