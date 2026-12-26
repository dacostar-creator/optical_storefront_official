import { Migration } from "@mikro-orm/migrations";

/**
 * F24 «Garantía de montura»: lo cobrado por la garantía de una línea vendida (`warranty_cents`, sin impuesto) y el impuesto que lleva
 * (`warranty_tax_cents`, 0 salvo que la tienda la declare gravable), en centavos, leído de la línea al proyectarla. Ya está DENTRO
 * de `list_cents` y `total_cents`; estas columnas solo dicen cuánto de ellos es garantía (desglose, vector fiscal, ventas gravables).
 * 0 = ninguna (y toda línea proyectada antes). Se ordena después de ExtendSaleFactSurcharge3. Solo aditiva e idempotente.
 */
export class ExtendSaleFactWarranty4 extends Migration {
  async up(): Promise<void> {
    this.addSql(`ALTER TABLE sale_fact ADD COLUMN IF NOT EXISTS warranty_cents INTEGER NOT NULL DEFAULT 0;`);
    this.addSql(`ALTER TABLE sale_fact ADD COLUMN IF NOT EXISTS warranty_tax_cents INTEGER NOT NULL DEFAULT 0;`);
  }

  async down(): Promise<void> {
    this.addSql(`ALTER TABLE sale_fact DROP COLUMN IF EXISTS warranty_tax_cents;`);
    this.addSql(`ALTER TABLE sale_fact DROP COLUMN IF EXISTS warranty_cents;`);
  }
}
