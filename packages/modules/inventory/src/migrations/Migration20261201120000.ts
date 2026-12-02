import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261201120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "reservation_item" add column if not exists "expires_at" timestamptz null;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_reservation_item_expires_at" ON "reservation_item" (expires_at) WHERE deleted_at IS NULL AND expires_at IS NOT NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_reservation_item_expires_at";`)
    this.addSql(
      `alter table if exists "reservation_item" drop column if exists "expires_at";`
    )
  }
}
