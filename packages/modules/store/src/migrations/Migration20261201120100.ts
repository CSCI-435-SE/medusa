import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261201120100 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "store" add column if not exists "checkout_hold_enabled" boolean not null default false, add column if not exists "checkout_hold_minutes" integer not null default 15;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "store" drop column if exists "checkout_hold_enabled", drop column if exists "checkout_hold_minutes";`
    )
  }
}
