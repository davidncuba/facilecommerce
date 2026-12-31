import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toastSaveError } from "../lib/api"
import {
  ORDER_EMAIL_LABELS,
  ORDER_EMAIL_STATUS,
  OrderEmailLine,
  orderEmailBadge,
  orderEmailsKey,
  useOrderEmails,
} from "../lib/emails"
import { resendBody } from "../lib/resend-body"
import { sdk } from "../lib/sdk"

type LineProps = {
  orderId: string
  line: OrderEmailLine
  title: string
  /** O endereço atual do pedido, para conferir antes de reenviar. */
  email: string
}

const EmailLine = ({ orderId, line, title, email }: LineProps) => {
  const queryClient = useQueryClient()
  // `null` com o campo fechado; `opened` é o valor com que ele abriu.
  const [form, setForm] = useState<{ opened: string; value: string } | null>(
    null
  )

  const resend = useMutation({
    mutationFn: ({ opened, value }: { opened: string; value: string }) =>
      sdk.client.fetch<{ status: string; reason?: string }>(
        `/admin/orders/${orderId}/emails/resend`,
        {
          method: "POST",
          body: resendBody(line, opened, value),
        }
      ),
    onSuccess: (result) => {
      if (result.status === "sent") {
        setForm(null)
        toast.success("E-mail enviado.")
      } else {
        toast.error(result.reason ?? "O e-mail não foi enviado.")
      }
    },
    onError: (error) =>
      toastSaveError(error, "Não foi possível reenviar. Tente de novo."),
    // O endereço do pedido pode ter mudado mesmo quando o envio falha.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: orderEmailsKey(orderId) }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
      ]),
  })

  return (
    <div className="flex flex-col gap-y-2 px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-x-2">
          <Text size="small" weight="plus">
            {title}
          </Text>
          <Badge size="2xsmall" color={ORDER_EMAIL_STATUS[line.status].color}>
            {orderEmailBadge(line)}
          </Badge>
        </div>
        {line.kind !== "owner_new_order" && form === null && (
          <Button
            size="small"
            variant="secondary"
            type="button"
            onClick={() => setForm({ opened: email, value: email })}
          >
            Reenviar
          </Button>
        )}
      </div>
      {line.reason && (
        <Text size="small" className="text-ui-fg-error">
          {line.reason}
        </Text>
      )}
      {form !== null && (
        <form
          className="flex flex-col gap-2 md:flex-row md:items-center"
          onSubmit={(event) => {
            event.preventDefault()
            resend.mutate(form)
          }}
        >
          <Input
            size="small"
            type="email"
            required
            aria-label={`E-mail para reenviar: ${title}`}
            value={form.value}
            onChange={(event) =>
              setForm({ ...form, value: event.target.value })
            }
          />
          <div className="flex gap-x-2">
            <Button size="small" type="submit" isLoading={resend.isPending}>
              Enviar
            </Button>
            <Button
              size="small"
              variant="secondary"
              type="button"
              disabled={resend.isPending}
              onClick={() => setForm(null)}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

const OrderEmailsWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const { data, isError } = useOrderEmails(order.id)
  const shipments =
    data?.emails.filter((line) => line.kind === "order_shipped") ?? []

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">E-mails</Heading>
      </div>
      {!data && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {isError ? "Não foi possível carregar os e-mails." : "Carregando..."}
        </Text>
      )}
      {data?.emails.map((line) => (
        <EmailLine
          key={`${line.kind}:${line.fulfillment_id}`}
          orderId={order.id}
          line={line}
          email={data.email}
          title={
            line.kind === "order_shipped" && shipments.length > 1
              ? `${ORDER_EMAIL_LABELS[line.kind]} (envio ${shipments.indexOf(line) + 1})`
              : ORDER_EMAIL_LABELS[line.kind]
          }
        />
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.after",
})

export default OrderEmailsWidget
