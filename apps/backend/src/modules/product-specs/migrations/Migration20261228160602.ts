import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261228160602 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "attribute_value" drop constraint if exists "attribute_value_kind_slug_unique";`);
    this.addSql(`create table if not exists "attribute_value" ("id" text not null, "kind" text check ("kind" in ('material', 'color', 'window_type')) not null, "slug" text not null, "label" text not null, "status" text check ("status" in ('active', 'review')) not null default 'active', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "attribute_value_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_attribute_value_deleted_at" ON "attribute_value" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_attribute_value_kind_slug_unique" ON "attribute_value" ("kind", "slug") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_spec" ("id" text not null, "material_id" text null, "color_id" text null, "window_type_id" text null, "grammage_gsm" integer null, "assembled_length_cm" real null, "assembled_width_cm" real null, "assembled_height_cm" real null, "min_quantity" integer null, "step_quantity" integer null, "production_days" integer null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_spec_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_spec_material_id" ON "product_spec" ("material_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_spec_color_id" ON "product_spec" ("color_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_spec_window_type_id" ON "product_spec" ("window_type_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_spec_deleted_at" ON "product_spec" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "variant_spec" ("id" text not null, "material_id" text null, "color_id" text null, "window_type_id" text null, "grammage_gsm" integer null, "assembled_length_cm" real null, "assembled_width_cm" real null, "assembled_height_cm" real null, "min_quantity" integer null, "step_quantity" integer null, "production_days" integer null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "variant_spec_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_variant_spec_material_id" ON "variant_spec" ("material_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_variant_spec_color_id" ON "variant_spec" ("color_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_variant_spec_window_type_id" ON "variant_spec" ("window_type_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_variant_spec_deleted_at" ON "variant_spec" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "product_spec" add constraint "product_spec_material_id_foreign" foreign key ("material_id") references "attribute_value" ("id") on update cascade on delete set null;`);
    this.addSql(`alter table if exists "product_spec" add constraint "product_spec_color_id_foreign" foreign key ("color_id") references "attribute_value" ("id") on update cascade on delete set null;`);
    this.addSql(`alter table if exists "product_spec" add constraint "product_spec_window_type_id_foreign" foreign key ("window_type_id") references "attribute_value" ("id") on update cascade on delete set null;`);

    this.addSql(`alter table if exists "variant_spec" add constraint "variant_spec_material_id_foreign" foreign key ("material_id") references "attribute_value" ("id") on update cascade on delete set null;`);
    this.addSql(`alter table if exists "variant_spec" add constraint "variant_spec_color_id_foreign" foreign key ("color_id") references "attribute_value" ("id") on update cascade on delete set null;`);
    this.addSql(`alter table if exists "variant_spec" add constraint "variant_spec_window_type_id_foreign" foreign key ("window_type_id") references "attribute_value" ("id") on update cascade on delete set null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "product_spec" drop constraint if exists "product_spec_material_id_foreign";`);

    this.addSql(`alter table if exists "product_spec" drop constraint if exists "product_spec_color_id_foreign";`);

    this.addSql(`alter table if exists "product_spec" drop constraint if exists "product_spec_window_type_id_foreign";`);

    this.addSql(`alter table if exists "variant_spec" drop constraint if exists "variant_spec_material_id_foreign";`);

    this.addSql(`alter table if exists "variant_spec" drop constraint if exists "variant_spec_color_id_foreign";`);

    this.addSql(`alter table if exists "variant_spec" drop constraint if exists "variant_spec_window_type_id_foreign";`);

    this.addSql(`drop table if exists "attribute_value" cascade;`);

    this.addSql(`drop table if exists "product_spec" cascade;`);

    this.addSql(`drop table if exists "variant_spec" cascade;`);
  }

}
