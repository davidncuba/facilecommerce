import { createPrivateKey } from "node:crypto"
import { execFileSync } from "node:child_process"
import { expect, it } from "vitest"
import { createCsr } from "../src/secrets"

it("gera chave ECDSA P-256 e CSR que a confere", () => {
  const { key, csr } = createCsr("api.yespack.com.br")
  expect(createPrivateKey(key).asymmetricKeyDetails?.namedCurve).toBe("prime256v1")
  const text = execFileSync("openssl", ["req", "-noout", "-verify", "-subject"], {
    input: csr,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "ignore"],
  })
  expect(text).toContain("api.yespack.com.br")
  expect(csr).not.toContain("PRIVATE")
})
