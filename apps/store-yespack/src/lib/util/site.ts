import "server-only"
import { headers } from "next/headers"

const configuredUrl = () => process.env.NEXT_PUBLIC_BASE_URL?.replace(/\/$/, "")

const originFromHeaders = (get: (name: string) => string | null) => {
  const host = (get("x-forwarded-host") ?? get("host"))?.split(",")[0].trim()
  if (!host) {
    return undefined
  }
  const proto = get("x-forwarded-proto")?.split(",")[0].trim() || "https"
  return `${proto}://${host}`
}

/** Origin for absolute URLs in server components (canonical, JSON-LD, OpenGraph). */
export const getSiteOrigin = async (): Promise<string> => {
  const configured = configuredUrl()
  if (configured) {
    return configured
  }
  const requestHeaders = await headers()
  return originFromHeaders((name) => requestHeaders.get(name)) || "http://localhost:8000"
}
