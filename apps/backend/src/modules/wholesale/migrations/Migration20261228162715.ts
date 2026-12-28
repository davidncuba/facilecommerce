import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261228162715 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "wholesale_tier" drop constraint if exists "wholesale_tier_min_quantity_unique";`);
    this.addSql(`alter table if exists "wholesale_override" drop constraint if exists "wholesale_override_variant_id_tier_min_quantity_unique";`);
    this.addSql(`create table if not exists "wholesale_override" ("id" text not null, "variant_id" text not null, "tier_min_quantity" integer not null, "unit_amount" numeric not null, "raw_unit_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wholesale_override_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wholesale_override_deleted_at" ON "wholesale_override" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wholesale_override_variant_id_tier_min_quantity_unique" ON "wholesale_override" ("variant_id", "tier_min_quantity") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "wholesale_tier" ("id" text not null, "min_quantity" integer not null, "max_quantity" integer null, "discount_percent" real not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wholesale_tier_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wholesale_tier_deleted_at" ON "wholesale_tier" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wholesale_tier_min_quantity_unique" ON "wholesale_tier" ("min_quantity") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "wholesale_override" cascade;`);

    this.addSql(`drop table if exists "wholesale_tier" cascade;`);
  }

}
