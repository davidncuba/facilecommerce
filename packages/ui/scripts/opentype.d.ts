/* Tipos mínimos do opentype.js 2.x (o pacote não publica tipos próprios). */
declare module "opentype.js" {
  export interface RenderOptions {
    kerning?: boolean
    letterSpacing?: number
    variation?: Record<string, number>
  }

  export interface PathDataOptions {
    decimalPlaces?: number
    flipY?: boolean
  }

  export interface Path {
    getBoundingBox(): { x1: number; y1: number; x2: number; y2: number }
    toPathData(options?: number | PathDataOptions): string
  }

  export interface Font {
    unitsPerEm: number
    tables: { os2: { sCapHeight: number; sxHeight: number } }
    getPath(text: string, x: number, y: number, fontSize: number, options?: RenderOptions): Path
    getPaths(text: string, x: number, y: number, fontSize: number, options?: RenderOptions): Path[]
  }

  export function parse(buffer: ArrayBuffer): Font

  const opentype: { parse: typeof parse }
  export default opentype
}
