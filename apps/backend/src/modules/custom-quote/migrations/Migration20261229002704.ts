import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261229002704 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "custom_quote" ("id" text not null, "name" text not null, "phone" text not null, "email" text not null, "company" text null, "purpose" text check ("purpose" in ('docinhos', 'ovo_de_colher', 'presente', 'outro')) null, "approx_measure" text null, "quantity" integer not null, "with_brand" boolean null, "desired_date" timestamptz null, "message" text null, "status" text check ("status" in ('novo', 'em_contato', 'fechado', 'perdido')) not null default 'novo', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "custom_quote_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_custom_quote_deleted_at" ON "custom_quote" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "custom_quote" cascade;`);
  }

}
