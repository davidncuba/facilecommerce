import * as Sentry from "@sentry/nextjs"
import { sentryOptions } from "@lib/sentry/options"

// Sentry do navegador. O ambiente vem do SENTRY_ENVIRONMENT do build
// (next.config.js), porque o navegador só enxerga as NEXT_PUBLIC_*.
const options = sentryOptions(
  process.env.NEXT_PUBLIC_SENTRY_DSN,
  process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT
)
if (options) {
  Sentry.init(options)
}
