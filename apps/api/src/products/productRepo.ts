import type { Allergen, Product, StoreSection, Unit } from '@meal-planner/core';
import type { Pool } from 'pg';

interface ProductRow {
  id: string;
  name: string;
  kroger_product_id: string | null;
  search_term: string;
  package_size: number;
  unit: Unit;
  section: StoreSection;
  is_staple: boolean;
  contains: Allergen[];
}

export function rowToProduct(r: ProductRow): Product {
  return {
    id: r.id,
    name: r.name,
    krogerProductId: r.kroger_product_id,
    searchTerm: r.search_term,
    packageSize: r.package_size,
    unit: r.unit,
    section: r.section,
    isStaple: r.is_staple,
    contains: r.contains,
  };
}

export class ProductRepo {
  constructor(private readonly pool: Pool) {}

  async all(): Promise<Product[]> {
    const { rows } = await this.pool.query<ProductRow>('SELECT * FROM products ORDER BY id');
    return rows.map(rowToProduct);
  }

  async byIds(ids: readonly string[]): Promise<Product[]> {
    const { rows } = await this.pool.query<ProductRow>(
      'SELECT * FROM products WHERE id = ANY($1)',
      [ids],
    );
    return rows.map(rowToProduct);
  }

  /** Substitutes for each product, best first. */
  async substitutes(ids: readonly string[]): Promise<Map<string, string[]>> {
    const { rows } = await this.pool.query<{ product_id: string; substitute_id: string }>(
      `SELECT product_id, substitute_id FROM product_substitutes
       WHERE product_id = ANY($1) ORDER BY product_id, rank`,
      [ids],
    );
    const map = new Map<string, string[]>();
    for (const r of rows)
      map.set(r.product_id, [...(map.get(r.product_id) ?? []), r.substitute_id]);
    return map;
  }

  async setKrogerId(id: string, krogerProductId: string): Promise<void> {
    await this.pool.query(
      'UPDATE products SET kroger_product_id = $2, updated_at = now() WHERE id = $1',
      [id, krogerProductId],
    );
  }
}
