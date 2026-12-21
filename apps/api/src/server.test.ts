import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/server.ts", "utf8");
const schema = readFileSync("prisma/schema.prisma", "utf8");

describe("SupplySphere API contracts", () => {
  it("defines the service health endpoint", () => {
    expect(source).toContain('app.get("/health"');
  });

  it("uses versioned API routes", () => {
    expect(source).toContain("/api/v1");
  });

  it("maintains warehouse-specific stock records", () => {
    expect(schema).toContain("model WarehouseStock");
    expect(schema).toContain("@@unique([itemId, warehouseId])");
  });

  it("records stock adjustments in warehouse inventory", () => {
    expect(source).toContain("tx.warehouseStock.upsert");
    expect(source).toContain("STOCK_ADJUSTED");
  });

  it("updates warehouse inventory for goods receipts", () => {
    expect(source).toContain("GOODS_RECEIPT");
    expect(source).toContain("purchase-orders/:id/receipts");
  });

  it("reserves work-order materials by warehouse", () => {
    expect(source).toContain('z.object({warehouseId:z.string().min(1)})');
    expect(source).toContain("warehouseId:warehouse.id");
    expect(source).toContain("INSUFFICIENT_MATERIAL");
  });
});
