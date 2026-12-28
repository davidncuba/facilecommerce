import Image from "next/image"

import LocalizedClientLink from "@modules/common/components/localized-client-link"

type LogoProps = {
  variant?: "color" | "mono-dark"
  className?: string
  "data-testid"?: string
}

const SOURCES = {
  color: "/brand/yespack-horizontal.svg",
  "mono-dark": "/brand/yespack-mono-escuro.svg",
} as const

// Proporção do SVG horizontal (viewBox 1965 x 453).
const WIDTH = 1965
const HEIGHT = 453

const Logo = ({ variant = "color", className, ...props }: LogoProps) => (
  <LocalizedClientLink
    href="/"
    className="inline-flex shrink-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    data-testid={props["data-testid"]}
  >
    <Image
      src={SOURCES[variant]}
      alt="Yespack — página inicial"
      width={WIDTH}
      height={HEIGHT}
      priority={variant === "color"}
      className={className ?? "h-8 w-auto"}
    />
  </LocalizedClientLink>
)

export default Logo
