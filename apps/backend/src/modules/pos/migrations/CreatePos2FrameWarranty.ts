import { Migration } from "@mikro-orm/migrations";

/**
 * F24 «Garantía de montura»: el ajuste de la tienda, `pos_setting.frame_warranty` = { enabled, price_cents, months, taxable, text }
 * (lib/frame-warranty.ts; NULL = los valores por defecto: activa, $30, 12 meses, sin impuesto) y, por venta, lo cobrado por garantía
 * (`pos_sale.warranty_cents`, sin impuesto; 0 = ninguna y toda venta anterior) para que «Descuentos y anulaciones» mida el % sobre
 * montura + lentes. Con el nombre ordenado después de CreatePos2, que crea pos_setting y pos_sale (tests/migration-order.test.ts).
 * Solo aditiva e idempotente.
 */
export class CreatePos2FrameWarranty extends Migration {
  async up(): Promise<void> {
    this.addSql(`ALTER TABLE pos_setting ADD COLUMN IF NOT EXISTS frame_warranty JSONB;`);
    this.addSql(`ALTER TABLE pos_sale ADD COLUMN IF NOT EXISTS warranty_cents INTEGER NOT NULL DEFAULT 0;`);
  }

  async down(): Promise<void> {
    this.addSql(`ALTER TABLE pos_sale DROP COLUMN IF EXISTS warranty_cents;`);
    this.addSql(`ALTER TABLE pos_setting DROP COLUMN IF EXISTS frame_warranty;`);
  }
}
