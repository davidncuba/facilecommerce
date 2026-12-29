import { slugifyAttribute } from "../../modules/product-specs/validation"
import type { StoreProfile } from "../store-profile"

/** Listas de Atributos que uma opção de produto pode seguir. */
export const OPTION_ATTRIBUTE_KINDS = ["color", "window_type"] as const
export type OptionAttributeKind = (typeof OPTION_ATTRIBUTE_KINDS)[number]

type AttributeOptionsMap = StoreProfile["attributeOptions"]
type OptionInput = { title: string; values: { id: string; value: string }[] }

const NOUN: Record<OptionAttributeKind, { article: string; noun: string }> = {
  color: { article: "A", noun: "cor" },
  window_type: { article: "O", noun: "visor" },
}

/**
 * Forma de comparação: sem acento, minúsculo e com espaços colapsados. É o
 * slug do Atributo, único por lista, então um valor casa com um só rótulo.
 */
export const normalizeLabel = (value: string): string => slugifyAttribute(value)

/** Lista que a opção segue, pelo título dela e os títulos do perfil. */
export function attributeKindForOption(
  title: string,
  map: AttributeOptionsMap
): OptionAttributeKind | null {
  const normalized = normalizeLabel(title)
  return (
    OPTION_ATTRIBUTE_KINDS.find(
      (kind) => !!map?.[kind] && normalizeLabel(map[kind]) === normalized
    ) ?? null
  )
}

/** O Atributo da lista igual ao valor, comparado por `normalizeLabel`. */
export function findAttribute<T extends { label: string }>(
  value: string,
  active: T[]
): T | undefined {
  const normalized = normalizeLabel(value)
  return active.find((attribute) => normalizeLabel(attribute.label) === normalized)
}

/** O rótulo da lista igual ao valor, ou `null`. */
export function canonicalValue(
  value: string,
  active: { label: string }[]
): string | null {
  return findAttribute(value, active)?.label ?? null
}

export function attributeOptionError(
  kind: OptionAttributeKind,
  value: string
): string {
  const { article, noun } = NOUN[kind]
  return `${article} ${noun} "${value}" não está na lista de Atributos. Cadastre em Atributos ou escolha um valor da lista.`
}

/** Recusa da ficha técnica quando o campo vem da opção `title`. */
export function optionLockedError(
  kind: OptionAttributeKind,
  title: string
): string {
  const { article, noun } = NOUN[kind]
  return `${article} ${noun} desta variante vem da opção ${title}. Altere a opção do produto.`
}

/**
 * Confere os valores das opções de Atributo. Devolve a mensagem do primeiro
 * valor fora da lista, ou os valores a trocar pelo rótulo da lista.
 */
export function checkOptionValues(
  options: OptionInput[],
  map: AttributeOptionsMap,
  active: Record<OptionAttributeKind, { label: string }[]>
): { message: string } | { renames: { id: string; value: string }[] } {
  const renames: { id: string; value: string }[] = []
  for (const option of options) {
    const kind = attributeKindForOption(option.title, map)
    if (!kind) {
      continue
    }
    for (const { id, value } of option.values) {
      const canonical = canonicalValue(value, active[kind])
      if (canonical === null) {
        return { message: attributeOptionError(kind, value) }
      }
      if (canonical !== value) {
        renames.push({ id, value: canonical })
      }
    }
  }
  return { renames }
}
