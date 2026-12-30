import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261230180000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "mercadopago_order_ref" ("id" text not null, "mp_order_id" text not null, "cart_id" text not null, "checked_at" timestamptz null, "resolved_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mercadopago_order_ref_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mercadopago_order_ref_deleted_at" ON "mercadopago_order_ref" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mercadopago_order_ref_mp_order_id_unique" ON "mercadopago_order_ref" ("mp_order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_mercadopago_order_ref_cart_id" ON "mercadopago_order_ref" ("cart_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "mercadopago_order_ref" cascade;`);
  }

}
