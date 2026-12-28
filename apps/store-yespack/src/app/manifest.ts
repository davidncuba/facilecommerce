import type { MetadataRoute } from "next"

// theme_color = token `primary` do tema Yespack (packages/ui/tokens/yespack.json).
// O manifest não lê variáveis CSS, então o valor é repetido aqui.
const PRIMARY = "#0D843B"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Yespack",
    short_name: "Yespack",
    start_url: "/",
    display: "browser",
    background_color: "#FFFFFF",
    theme_color: PRIMARY,
    icons: [
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  }
}
