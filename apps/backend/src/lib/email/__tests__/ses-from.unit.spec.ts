import { SESv2Client } from "@aws-sdk/client-sesv2"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import SesNotificationService from "../../../modules/ses-notification/service"

const original = process.env.STORE_PROFILE_PATH
const dir = mkdtempSync(path.join(tmpdir(), "ses-from-"))
const base = JSON.parse(readFileSync(original!, "utf-8"))

afterAll(() => {
  process.env.STORE_PROFILE_PATH = original
  rmSync(dir, { recursive: true, force: true })
})

/** O remetente que o provider manda ao SES com o perfil informado. */
const sender = async (name: string, email: object | undefined) => {
  const file = path.join(dir, name)
  writeFileSync(file, JSON.stringify({ ...base, email }))
  process.env.STORE_PROFILE_PATH = file
  const send = jest
    .spyOn(SESv2Client.prototype, "send")
    .mockImplementation(async () => ({ MessageId: "1" }))
  const service = new SesNotificationService({}, {
    from: "pedidos@exemplo.com.br",
    region: "us-east-1",
    configurationSet: "teste",
  })

  await service.send({
    to: "cliente@exemplo.com.br",
    channel: "email",
    template: "order_confirmed",
    content: { subject: "Assunto", html: "<p>Oi</p>" },
  })

  const command = send.mock.calls[0][0] as { input: { FromEmailAddress: string } }
  send.mockRestore()
  return command.input.FromEmailAddress
}

it("o nome do remetente é a marca do perfil", async () => {
  expect(
    await sender("loja.json", { ...base.email, brandName: "Loja Teste" })
  ).toBe("Loja Teste <pedidos@exemplo.com.br>")
})

it("sem email no perfil, o remetente é só o endereço", async () => {
  expect(await sender("sem-email.json", undefined)).toBe("pedidos@exemplo.com.br")
})
