import { HttpTypes } from "@medusajs/types"
import { beforeEach, describe, expect, it, vi } from "vitest"

const getRegion = vi.fn()

vi.mock("@lib/data/regions", () => ({
  getRegion: (countryCode: string) => getRegion(countryCode),
}))

import {
  STORE_COUNTRY,
  STORE_CURRENCY,
  STORE_LOCALE,
  getStoreRegion,
} from "../region"

describe("região fixa da loja", () => {
  beforeEach(() => {
    getRegion.mockReset()
  })

  it("usa Brasil, pt-BR e BRL", () => {
    expect(STORE_COUNTRY).toBe("br")
    expect(STORE_LOCALE).toBe("pt-BR")
    expect(STORE_CURRENCY).toBe("brl")
  })

  it("devolve a região do Brasil", async () => {
    const region = {
      id: "reg_br",
      currency_code: "brl",
    } as HttpTypes.StoreRegion
    getRegion.mockResolvedValue(region)

    await expect(getStoreRegion()).resolves.toBe(region)
    expect(getRegion).toHaveBeenCalledWith("br")
  })

  it("lança erro quando a região não existe", async () => {
    getRegion.mockResolvedValue(undefined)

    await expect(getStoreRegion()).rejects.toThrow(
      "Região do Brasil não encontrada no Medusa."
    )
  })
})
