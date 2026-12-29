/* Gera os logos em vetor e as exportações (PNG, ICO, OG) de todas as marcas. */
import { exportBrand } from "./brand-export"
import { makecub } from "./brands/makecub"
import { yespack } from "./brands/yespack"

await Promise.all([yespack, makecub].map(exportBrand))
