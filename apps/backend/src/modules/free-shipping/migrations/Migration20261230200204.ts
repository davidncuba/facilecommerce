import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261230200204 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "free_shipping_rule" ("id" text not null, "enabled" boolean not null, "min_subtotal" numeric null, "starts_on" text null, "ends_on" text null, "states" jsonb not null, "raw_min_subtotal" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "free_shipping_rule_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_free_shipping_rule_deleted_at" ON "free_shipping_rule" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "free_shipping_rule" cascade;`);
  }

}
