import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Configuração de texto `medusa_search_portuguese`, que o provider postgres da
 * busca usa com `language: "portuguese"` (só a de inglês vem na migração dele).
 * Mesmo estilo da `Migration20260807120000` do `@medusajs/search-postgres`:
 * idempotente e sem derrubar o `db:migrate` quando falta privilégio. Sem
 * `unaccent`, cria a cópia de `portuguese` sem tirar acentos.
 */
export class Migration20261229130000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      DO $$
      BEGIN
        BEGIN
          CREATE EXTENSION IF NOT EXISTS unaccent;
        EXCEPTION WHEN OTHERS THEN
          RAISE NOTICE 'product-specs: could not enable unaccent (%).', SQLERRM;
        END;
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_ts_config WHERE cfgname = 'medusa_search_portuguese'
          ) THEN
            CREATE TEXT SEARCH CONFIGURATION medusa_search_portuguese (COPY = portuguese);
            IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'unaccent') THEN
              ALTER TEXT SEARCH CONFIGURATION medusa_search_portuguese
                ALTER MAPPING FOR hword, hword_part, word
                WITH unaccent, portuguese_stem;
            ELSE
              RAISE NOTICE 'product-specs: unaccent unavailable, medusa_search_portuguese keeps accents.';
            END IF;
          END IF;
        EXCEPTION WHEN OTHERS THEN
          RAISE NOTICE 'product-specs: could not create medusa_search_portuguese (%).', SQLERRM;
        END;
      END
      $$;
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop text search configuration if exists medusa_search_portuguese;`);
  }
}
