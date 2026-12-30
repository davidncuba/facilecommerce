import { App } from "aws-cdk-lib"

import { SharedStack } from "../lib/shared-stack"

const app = new App()

// Conta dedicada ao e-commerce. Fixa, para o synth não consultar a AWS.
new SharedStack(app, "FacileShared", {
  env: { account: "887970540108", region: "us-east-1" },
})
