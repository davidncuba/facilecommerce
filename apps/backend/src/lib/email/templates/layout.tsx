import {
  Body,
  Column,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Row,
  Section,
  Text,
} from "@react-email/components"
import type { CSSProperties, ReactNode } from "react"
import type { EmailBrand } from "../../store-profile"
import { formatBRL } from "../format"
import type { OrderEmailView } from "../order-view"

export const COLORS = {
  background: "#f3f4f6",
  card: "#ffffff",
  text: "#1E2B3A",
  muted: "#6b7280",
  green: "#0D843B",
  greenBox: "#f0f8f3",
  footer: "#f9fafb",
  border: "#e5e7eb",
}

export const STYLES = {
  text: { fontSize: "14px", lineHeight: "20px", margin: "0 0 12px" },
  muted: {
    color: COLORS.muted,
    fontSize: "13px",
    lineHeight: "18px",
    margin: "0 0 12px",
  },
  link: {
    color: COLORS.text,
    textDecoration: "underline",
    wordBreak: "break-all",
  },
} satisfies Record<string, CSSProperties>

export function Layout({
  logoUrl,
  brand,
  title,
  children,
}: {
  logoUrl: string
  brand: EmailBrand
  title: string
  children: ReactNode
}) {
  return (
    <Html lang="pt-BR">
      <Head />
      <Body
        style={{
          backgroundColor: COLORS.background,
          color: COLORS.text,
          fontFamily: "Arial, Helvetica, sans-serif",
          margin: 0,
          padding: "24px 8px",
        }}
      >
        <Container style={{ backgroundColor: COLORS.card, maxWidth: "520px" }}>
          <Section
            style={{
              padding: "20px 24px",
              borderBottom: `3px solid ${COLORS.green}`,
            }}
          >
            <Img
              src={logoUrl}
              alt={brand.brandName}
              width={String(brand.logoWidth)}
              height={String(brand.logoHeight)}
            />
          </Section>
          <Section style={{ padding: "24px" }}>
            <Heading
              as="h1"
              style={{
                color: COLORS.text,
                fontSize: "20px",
                lineHeight: "26px",
                margin: "0 0 8px",
              }}
            >
              {title}
            </Heading>
            {children}
          </Section>
          <Section
            style={{ backgroundColor: COLORS.footer, padding: "16px 24px" }}
          >
            {[
              "Dúvidas? É só responder este e-mail.",
              brand.footer,
            ].map((line) => (
              <Text
                key={line}
                style={{
                  color: COLORS.muted,
                  fontSize: "12px",
                  lineHeight: "18px",
                  margin: 0,
                }}
              >
                {line}
              </Text>
            ))}
          </Section>
        </Container>
      </Body>
    </Html>
  )
}

function Line({
  label,
  detail,
  value,
  bold,
}: {
  label: string
  detail?: string
  value: string
  bold?: boolean
}) {
  const cell: CSSProperties = {
    borderTop: `1px solid ${COLORS.border}`,
    fontSize: bold ? "16px" : "14px",
    fontWeight: bold ? "bold" : "normal",
    lineHeight: "20px",
    padding: "8px 0",
    verticalAlign: "top",
  }
  return (
    <Row>
      <Column style={cell}>
        {label}
        {detail ? (
          <>
            <br />
            <span style={{ color: COLORS.muted, fontSize: "13px" }}>
              {detail}
            </span>
          </>
        ) : null}{" "}
      </Column>
      <Column
        align="right"
        style={{ ...cell, paddingLeft: "12px", whiteSpace: "nowrap" }}
      >
        {value}
      </Column>
    </Row>
  )
}

/** Itens, desconto, frete e total, com os valores à direita. */
export function OrderSummary({ view }: { view: OrderEmailView }) {
  const { shipping } = view
  return (
    <Section style={{ margin: "0 0 16px" }}>
      {view.items.map((item, index) => (
        <Line
          key={index}
          label={item.title}
          detail={[
            item.variant,
            `${item.quantity} × ${formatBRL(item.unitPrice)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
          value={formatBRL(item.total)}
        />
      ))}
      <Line label="Subtotal" value={formatBRL(view.subtotal)} />
      {view.discount > 0 ? (
        <Line
          label="Desconto"
          detail={view.promoCodes.join(", ") || undefined}
          value={`− ${formatBRL(view.discount)}`}
        />
      ) : null}
      {shipping ? (
        <Line
          label="Frete"
          detail={shipping.name}
          value={`${formatBRL(shipping.amount)}${shipping.free ? " grátis" : ""}`}
        />
      ) : null}
      <Line label="Total" value={formatBRL(view.total)} bold />
    </Section>
  )
}
