import { App } from "aws-cdk-lib"

import { SharedStack } from "../lib/shared-stack"
import { StoreStack } from "../lib/store-stack"

const app = new App()

// Conta dedicada ao e-commerce. Fixa, para o synth não consultar a AWS.
const env = { account: "887970540108", region: "us-east-1" }

const shared = new SharedStack(app, "FacileShared", { env })
new StoreStack(app, "FacileStore-yespack", { env, shared, slug: "yespack" })
