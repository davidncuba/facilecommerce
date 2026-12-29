import { createHmac } from "crypto"
import { adoptionToken, verifyAdoptionToken } from "../adoption"

const token = adoptionToken("segredo", "ORD1", "cart_1")

it("é o HMAC-SHA256 em hex de order:carrinho", () =>
  expect(token).toBe(
    createHmac("sha256", "segredo").update("ORD1:cart_1").digest("hex")
  ))

it("aceita só o token do mesmo segredo, Order e carrinho", () => {
  expect(verifyAdoptionToken("segredo", "ORD1", "cart_1", token)).toBe(true)
  expect(verifyAdoptionToken("outro", "ORD1", "cart_1", token)).toBe(false)
  expect(verifyAdoptionToken("segredo", "ORD2", "cart_1", token)).toBe(false)
  expect(verifyAdoptionToken("segredo", "ORD1", "cart_2", token)).toBe(false)
})

it.each([undefined, null, 1, "", "abc", "é".repeat(64)])(
  "recusa o token malformado %p",
  (value) =>
    expect(verifyAdoptionToken("segredo", "ORD1", "cart_1", value)).toBe(false)
)
