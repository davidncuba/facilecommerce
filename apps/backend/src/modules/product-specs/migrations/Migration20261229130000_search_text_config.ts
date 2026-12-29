import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Configuração de texto `medusa_search_portuguese`, que o provider postgres da
 * busca usa com `language: "portuguese"` (só a de inglês vem na migração dele).
 * Idempotente. Só a falta de `unaccent` (extensão ausente ou sem privilégio)
 * tem saída: a cópia de `portuguese` sem tirar acentos. Uma falha ao criar a
 * configuração derruba o `db:migrate`, em vez de aparecer só na busca.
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
      END
      $$;
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop text search configuration if exists medusa_search_portuguese;`);
  }
}
