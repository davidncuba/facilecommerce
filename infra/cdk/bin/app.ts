import { join } from "node:path"
import { App } from "aws-cdk-lib"
import { loadStores } from "@facilecommerce/infra-stores"

import { SharedStack } from "../lib/shared-stack"
import { StoreStack } from "../lib/store-stack"

const app = new App()

// Conta dedicada ao e-commerce. Fixa, para o synth não consultar a AWS.
const env = { account: "887970540108", region: "us-east-1" }

const shared = new SharedStack(app, "FacileShared", { env })
// Uma stack por stores/<slug>/deploy.json.
for (const store of loadStores(join(__dirname, "../../../stores"))) {
  new StoreStack(app, `FacileStore-${store.slug}`, { env, shared, store })
}
