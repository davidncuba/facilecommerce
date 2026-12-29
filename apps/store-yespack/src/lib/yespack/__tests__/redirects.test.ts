import { describe, expect, it } from "vitest"

import { legacyRedirect } from "../redirects"

describe("legacyRedirect", () => {
  it.each([
    ["/br", "/"],
    ["/br/", "/"],
    ["/dk", "/"],
    ["/br/store", "/produtos"],
    ["/dk/store?x=1", "/produtos?x=1"],
    ["/br/search", "/produtos"],
    ["/br/search?q=caixa", "/produtos?q=caixa"],
    ["/br/products/ficticio-caixa-8x8x3", "/produto/ficticio-caixa-8x8x3"],
    ["/us/products/caixa?v=1", "/produto/caixa?v=1"],
    ["/br/categories/docinhos", "/categoria/docinhos"],
    ["/br/categories/a/b", "/categoria/b"],
    ["/br/collections/destaque", "/produtos"],
    ["/br/cart", "/carrinho"],
    ["/dk/cart", "/carrinho"],
    ["/cart", "/carrinho"],
    ["/cart?error=order_failed", "/carrinho?error=order_failed"],
    ["/br/privacy", "/politicas/privacidade"],
    ["/br/terms", "/politicas/condicoes"],
    ["/br/returns", "/politicas/trocas"],
    ["/br/shipping", "/politicas/entregas"],
    ["/br/contact", "/sobre"],
  ])("%s -> %s", (from, to) => {
    expect(legacyRedirect(from)).toBe(to)
  })

  it.each([
    "/br/checkout",
    "/br/checkout?step=address",
    "/br/order/123/confirmed",
    "/br/account",
    "/br/account/orders",
    "/br/cart/add",
    "/br/cart/resume/cart_123",
    "/cart/add",
    "/produto/x",
    "/produtos",
    "/carrinho",
    "/politicas/privacidade",
    "/",
    "/api/payment-return",
    "/_next/static/chunk.js",
    "/robots.txt",
    "/brand/yespack-horizontal.svg",
  ])("%s -> null", (path) => {
    expect(legacyRedirect(path)).toBeNull()
  })
})
