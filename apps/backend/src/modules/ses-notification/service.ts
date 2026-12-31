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

export type SesOptions = {
  from: string
  /** Nome exibido junto do remetente. */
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

/** Endereço inválido ou na lista de supressão. */
const ADDRESS_ERRORS = ["MessageRejected", "BadRequestException"]

const toSendError = (error: unknown): SesSendError => {
  const { name, $metadata } = error as {
    name?: string
    $metadata?: { httpStatusCode?: number }
  }
  const status = $metadata?.httpStatusCode

  if (name && LIMIT_ERRORS.includes(name)) {
    return new SesSendError(
      "O limite de envio do SES foi atingido. Tente de novo em instantes.",
      true
    )
  }
  // Sem status, o SES nem respondeu: rede, tempo esgotado, credencial.
  if (!status || status >= 500) {
    return new SesSendError(
      "Não foi possível falar com o SES. Tente de novo em instantes.",
      true
    )
  }
  if (name && ADDRESS_ERRORS.includes(name)) {
    return new SesSendError(
      "O SES recusou o e-mail: endereço inválido ou bloqueado.",
      false
    )
  }
  if (name === "MailFromDomainNotVerifiedException") {
    return new SesSendError(
      "O SES recusou o e-mail: o domínio de envio não está verificado.",
      false
    )
  }
  return new SesSendError(`O SES recusou o e-mail (${name}).`, false)
}

class SesNotificationService extends AbstractNotificationProviderService {
  static identifier = "ses"

  private readonly options_: SesOptions
  private readonly client_: SESv2Client

  constructor(_container: Record<string, unknown>, options: SesOptions) {
    super()
    this.options_ = options
    const { region, endpoint } = options
    // As credenciais vêm da cadeia padrão do SDK (o papel da instância).
    this.client_ = new SESv2Client({ region, ...(endpoint && { endpoint }) })
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    const { subject, html, text } = notification.content ?? {}
    if (!subject || !html) {
      throw new SesSendError("O e-mail está sem assunto ou sem conteúdo.", false)
    }
    const { from, fromName = "Yespack", configurationSet } = this.options_
    const utf8 = (data: string) => ({ Data: data, Charset: "UTF-8" })

    let output: SendEmailCommandOutput
    try {
      output = await this.client_.send(
        new SendEmailCommand({
          FromEmailAddress: `${fromName} <${from}>`,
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
