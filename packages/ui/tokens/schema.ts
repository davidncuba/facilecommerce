import { z } from "zod"

const hex = z.string().regex(/^#[0-9a-f]{6}$/i)

const scale = z.strictObject({
  50: hex,
  100: hex,
  200: hex,
  300: hex,
  400: hex,
  500: hex,
  600: hex,
  700: hex,
  800: hex,
  900: hex,
  950: hex,
})

type Scales = Record<string, z.infer<typeof scale>> & {
  neutral: z.infer<typeof scale>
}

// Só a neutra é obrigatória; as demais têm o nome que a marca quiser. Record
// (e não object) para manter a ordem do arquivo no CSS e no manual.
const scales = z
  .record(z.string().regex(/^[a-z]+$/), scale)
  .refine((value) => "neutral" in value, "falta a escala neutral")
  .transform((value) => value as Scales)

const semantic = z.strictObject({
  background: hex,
  foreground: hex,
  card: hex,
  "card-foreground": hex,
  popover: hex,
  "popover-foreground": hex,
  primary: hex,
  "primary-foreground": hex,
  secondary: hex,
  "secondary-foreground": hex,
  muted: hex,
  "muted-foreground": hex,
  accent: hex,
  "accent-foreground": hex,
  destructive: hex,
  "destructive-foreground": hex,
  border: hex,
  input: hex,
  ring: hex,
  success: hex,
  "success-foreground": hex,
  warning: hex,
  "warning-foreground": hex,
  wholesale: hex,
  "wholesale-foreground": hex,
  "wholesale-muted": hex,
})

const semanticName = semantic.keyof()

// Nomes de fonte e sombras vão direto para o CSS: sem aspas, ";" ou chaves.
const fontFamily = z.string().regex(/^[A-Za-z0-9 -]+$/)
const shadow = z.string().regex(/^[^;{}]+$/)

export const StoreTokens = z.strictObject({
  // Vira o nome do arquivo em src/themes.
  name: z.string().regex(/^[a-z0-9-]+$/),
  colors: z.strictObject({
    scales,
    semantic,
  }),
  fonts: z.strictObject({ heading: fontFamily, body: fontFamily }),
  radius: z.strictObject({ base: z.number().nonnegative() }),
  shadows: z.strictObject({ sm: shadow, md: shadow }),
  contrastPairs: z.array(
    z.strictObject({
      fg: semanticName,
      bg: semanticName,
      kind: z.enum(["text", "large", "graphic"]),
    })
  ),
})

export type StoreTokens = z.infer<typeof StoreTokens>
