// Razão de contraste da WCAG 2.x entre duas cores #RRGGBB.
function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)

  if (!match) {
    throw new Error(`Cor inválida (esperado #RRGGBB): ${hex}`)
  }

  const [r, g, b] = match.slice(1).map((channel) => {
    const value = parseInt(channel, 16) / 255

    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(hexA: string, hexB: string): number {
  const [darker, lighter] = [luminance(hexA), luminance(hexB)].sort(
    (a, b) => a - b
  )

  return (lighter + 0.05) / (darker + 0.05)
}
