/** CPF e CNPJ. A loja repete estes validadores com os mesmos vetores de teste. */

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "")
}

const CPF_WEIGHTS = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]
const CNPJ_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

function checkDigit(digits: string, weights: number[]) {
  // O primeiro dígito usa o fim da mesma tabela de pesos do segundo.
  const used = weights.slice(weights.length - digits.length)
  const sum = used.reduce((total, weight, i) => total + Number(digits[i]) * weight, 0)
  const rest = sum % 11
  return rest < 2 ? 0 : 11 - rest
}

function isValid(value: string, length: number, weights: number[]) {
  const digits = onlyDigits(value)
  // Repetições como 11111111111 passam na conta, mas não existem.
  if (digits.length !== length || /^(\d)\1*$/.test(digits)) {
    return false
  }
  return [length - 2, length - 1].every(
    (size) => checkDigit(digits.slice(0, size), weights) === Number(digits[size])
  )
}

export function isValidCpf(digits: string): boolean {
  return isValid(digits, 11, CPF_WEIGHTS)
}

export function isValidCnpj(digits: string): boolean {
  return isValid(digits, 14, CNPJ_WEIGHTS)
}
