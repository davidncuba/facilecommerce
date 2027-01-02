import {
  SendEmailCommand,
  SESv2Client,
  type SendEmailCommandOutput,
} from "@aws-sdk/client-sesv2"
import type {
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import { AbstractNotificationProviderService } from "@medusajs/framework/utils"
import { loadCurrentStoreProfile } from "../../lib/store-profile"

export type SesOptions = {
  from: string
  /** Nome exibido junto do remetente; sem ele, a marca do perfil da loja. */
  fromName?: string
  region: string
  configurationSet: string
  /** Só em testes: um SES falso. */
  endpoint?: string
}

/**
 * A mensagem é a própria `reason`: o Notification Module só preserva a mensagem
 * ao repassar o erro, e a do SDK pode trazer o endereço do destinatário.
 */
export class SesSendError extends Error {
  name = "SesSendError"

  constructor(
    readonly reason: string,
    readonly retryable: boolean
  ) {
    super(reason)
  }
}

const LIMIT_ERRORS = [
  "TooManyRequestsException",
  "LimitExceededException",
  "ThrottlingException",
]

/** Razões fixas; o nome do erro do SDK vai depois, entre parênteses. */
const REASONS = {
  limit: "O limite de envio do SES foi atingido. Tente de novo em instantes.",
  unreachable: "Não foi possível falar com o SES. Tente de novo em instantes.",
  rejected: "O SES recusou o e-mail: endereço inválido ou bloqueado.",
  badRequest: "O SES recusou o pedido de envio.",
  domain: "O SES recusou o e-mail: o domínio de envio não está verificado.",
  other: "O SES recusou o e-mail.",
} as const

const RETRYABLE_REASONS: string[] = [REASONS.limit, REASONS.unreachable]

/**
 * O Notification Module repassa a falha do provider só com a mensagem (o
 * `retryable` se perde): a razão retryable é reconhecida pelo texto.
 */
export function isRetryableSesFailure(message: string): boolean {
  return RETRYABLE_REASONS.some((reason) => message.includes(reason))
}

/**
 * A razão do provider dentro da mensagem do Notification Module (a linha que
 * começa por uma das razões fixas), ou `null` se a falha não veio do SES.
 */
export function sesFailureReason(message: string): string | null {
  const reasons: string[] = Object.values(REASONS)
  return (
    message
      .split("\n")
      .map((line) => line.trim())
      .find((line) => reasons.some((reason) => line.startsWith(reason))) ?? null
  )
}

const toSendError = (error: unknown): SesSendError => {
  const { name, $metadata } = error as {
    name?: string
    $metadata?: { httpStatusCode?: number }
  }
  const status = $metadata?.httpStatusCode
  // Só o nome do erro, para diagnóstico: a mensagem do SDK pode ter o endereço.
  const withName = (reason: string, retryable: boolean) =>
    new SesSendError(
      name && /^\w+$/.test(name) ? `${reason} (${name})` : reason,
      retryable
    )

  if (name && LIMIT_ERRORS.includes(name)) {
    return withName(REASONS.limit, true)
  }
  // Sem status, o SES nem respondeu: rede, tempo esgotado, credencial.
  if (!status || status >= 500) {
    return withName(REASONS.unreachable, true)
  }
  if (name === "MessageRejected") {
    return withName(REASONS.rejected, false)
  }
  // Destinatário suprimido, mas também qualquer outro campo recusado.
  if (name === "BadRequestException") {
    return withName(REASONS.badRequest, false)
  }
  if (name === "MailFromDomainNotVerifiedException") {
    return withName(REASONS.domain, false)
  }
  return withName(REASONS.other, false)
}

class SesNotificationService extends AbstractNotificationProviderService {
  static identifier = "ses"

  private readonly options_: SesOptions
  private readonly client_: SESv2Client
  private readonly fromName_?: string

  constructor(_container: Record<string, unknown>, options: SesOptions) {
    super()
    this.options_ = options
    // Lido uma vez, na subida.
    this.fromName_ =
      options.fromName ?? loadCurrentStoreProfile().email?.brandName
    const { region, endpoint } = options
    // As credenciais vêm da cadeia padrão do SDK (o papel da instância).
    this.client_ = new SESv2Client({
      region,
      ...(endpoint && { endpoint }),
      // A nova tentativa de limite, tempo esgotado e 5xx é a do SDK, aqui
      // dentro do envio; não há outra por fora.
      maxAttempts: 3,
      // Sem limite, um SES que não responde prende o subscriber, e sem
      // `throwOnRequestTimeout` o SDK só avisa no log. No pior caso são
      // 3 x (5 s + 10 s) = 45 s mais a espera entre tentativas, abaixo dos
      // 60 s da trava do envio (`LOCK_TIMEOUT` em `send-order-email.ts`).
      requestHandler: {
        connectionTimeout: 5_000,
        requestTimeout: 10_000,
        throwOnRequestTimeout: true,
      },
    })
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    const { subject, html, text } = notification.content ?? {}
    if (!subject || !html) {
      throw new SesSendError("O e-mail está sem assunto ou sem conteúdo.", false)
    }
    const { from, configurationSet } = this.options_
    const fromName = this.fromName_
    const utf8 = (data: string) => ({ Data: data, Charset: "UTF-8" })

    let output: SendEmailCommandOutput
    try {
      output = await this.client_.send(
        new SendEmailCommand({
          FromEmailAddress: fromName ? `${fromName} <${from}>` : from,
          Destination: { ToAddresses: [notification.to] },
          ConfigurationSetName: configurationSet,
          Content: {
            Simple: {
              Subject: utf8(subject),
              Body: { Html: utf8(html), ...(text && { Text: utf8(text) }) },
            },
          },
        })
      )
    } catch (error) {
      throw toSendError(error)
    }

    return { id: output.MessageId }
  }
}

export default SesNotificationService
