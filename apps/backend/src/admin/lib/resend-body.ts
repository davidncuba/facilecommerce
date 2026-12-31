/**
 * Corpo de `POST /admin/orders/:id/emails/resend`. O endereço só vai quando o
 * campo mudou desde que foi aberto: um formulário parado não grava de volta um
 * endereço antigo.
 */
export const resendBody = (
  line: { kind: string; fulfillment_id: string | null },
  opened: string,
  value: string
) => ({
  kind: line.kind,
  ...(line.fulfillment_id && { fulfillment_id: line.fulfillment_id }),
  ...(value !== opened && { email: value }),
})
