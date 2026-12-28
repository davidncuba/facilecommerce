/** `amount` é decimal, como no Medusa v2: 2.5 = R$ 2,50. */
export function formatMoney(
  amount: number,
  currencyCode: string,
  locale: string
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode.toUpperCase(),
  }).format(amount)
}
