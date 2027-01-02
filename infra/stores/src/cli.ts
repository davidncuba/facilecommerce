import { resolve } from "node:path"
import { parseArgs } from "node:util"
import { generate } from "./generate"

// Roda na construção da imagem do backend:
//   pnpm --filter @facilecommerce/infra-stores generate --stores <pasta> --out <pasta>
const USAGE = "uso: cli.ts generate --stores <pasta das lojas> --out <pasta de saída>"

function main(argv: string[]) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { stores: { type: "string" }, out: { type: "string" } },
  })
  if (positionals.join(" ") !== "generate" || !values.stores || !values.out) {
    throw new Error(USAGE)
  }
  const stores = generate(resolve(values.stores), resolve(values.out))
  console.log(`gerado em ${resolve(values.out)}: ${stores.map((store) => store.slug).join(", ")}`)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
