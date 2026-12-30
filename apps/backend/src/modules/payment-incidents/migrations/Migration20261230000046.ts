import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261230000046 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "unplaced_payment" drop constraint if exists "unplaced_payment_mp_order_id_unique";`);
    this.addSql(`create table if not exists "backorder_hold" ("id" text not null, "cart_id" text not null, "variant_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "backorder_hold_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_backorder_hold_deleted_at" ON "backorder_hold" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_backorder_hold_cart_id" ON "backorder_hold" ("cart_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "unplaced_payment" ("id" text not null, "mp_order_id" text not null, "cart_id" text not null, "amount" numeric not null, "reason" text not null, "resolved_at" timestamptz null, "last_attempt_at" timestamptz null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "unplaced_payment_pkey" primary key ("id"));`);
    // Um banco de dev que rodou a versão anterior desta migração já tem a tabela,
    // sem esta coluna: o `create table if not exists` acima não a acrescenta.
    this.addSql(`alter table if exists "unplaced_payment" add column if not exists "last_attempt_at" timestamptz null;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_unplaced_payment_deleted_at" ON "unplaced_payment" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_unplaced_payment_mp_order_id_unique" ON "unplaced_payment" ("mp_order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_unplaced_payment_cart_id" ON "unplaced_payment" ("cart_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "backorder_hold" cascade;`);

    this.addSql(`drop table if exists "unplaced_payment" cascade;`);
  }

}
