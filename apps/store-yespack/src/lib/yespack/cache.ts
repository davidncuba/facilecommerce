/**
 * Tempo de cache das leituras de catálogo (produtos, coleções, categorias,
 * atacado e especificações): uma mudança feita no admin chega à loja em até
 * 5 minutos, sem novo deploy.
 */
export const CATALOG_REVALIDATE_SECONDS = 300
