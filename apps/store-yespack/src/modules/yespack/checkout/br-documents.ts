/**
 * CPF e CNPJ. Cópia de apps/backend/src/lib/checkout/br-documents.ts (a loja
 * não importa do backend): mudar um lado pede mudar o outro, com os mesmos
 * vetores de teste.
 */

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "")
}

const CPF_WEIGHTS = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]
const CNPJ_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

// CNPJ alfanumérico da Receita: letras nas 12 primeiras posições.
const CPF_SHAPE = /^\d{11}$/
const CNPJ_SHAPE = /^[0-9A-Z]{12}\d{2}$/

/** Tira a pontuação do CNPJ e põe as letras em maiúsculas. */
export function normalizeCnpj(value: string): string {
  return value.replace(/[./\s-]/g, "").toUpperCase()
}

function checkDigit(digits: string, weights: number[]) {
  // O primeiro dígito usa o fim da mesma tabela de pesos do segundo.
  const used = weights.slice(weights.length - digits.length)
  // Cada caractere vale o código ASCII menos 48: "0" é 0, "A" é 17.
  const charValue = (char: string) => char.charCodeAt(0) - 48
  const sum = used.reduce((total, weight, i) => total + charValue(digits[i]) * weight, 0)
  const rest = sum % 11
  return rest < 2 ? 0 : 11 - rest
}

function isValid(value: string, shape: RegExp, weights: number[]) {
  // Repetições como 11111111111 passam na conta, mas não existem.
  if (!shape.test(value) || /^(.)\1*$/.test(value)) {
    return false
  }
  return [value.length - 2, value.length - 1].every(
    (size) => checkDigit(value.slice(0, size), weights) === Number(value[size])
  )
}

export function isValidCpf(digits: string): boolean {
  return isValid(onlyDigits(digits), CPF_SHAPE, CPF_WEIGHTS)
}

export function isValidCnpj(value: string): boolean {
  return isValid(normalizeCnpj(value), CNPJ_SHAPE, CNPJ_WEIGHTS)
}
