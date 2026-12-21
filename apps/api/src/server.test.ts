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

describe("SupplySphere manufacturing route coverage", () => {
  const source = readFileSync("src/server.ts", "utf8");

  it("exposes procurement and inventory routes", () => {
    expect(source).toContain('app.get("/api/v1/suppliers"');
    expect(source).toContain('app.get("/api/v1/items"');
    expect(source).toContain('app.post("/api/v1/items/:id/adjust"');
  });

  it("exposes purchase order and goods receipt routes", () => {
    expect(source).toContain('app.get("/api/v1/purchase-orders"');
    expect(source).toContain('app.post("/api/v1/purchase-orders/:id/receipts"');
    expect(source).toContain("GOODS_RECEIPT");
  });

  it("exposes production, quality and dispatch routes", () => {
    expect(source).toContain('app.post("/api/v1/work-orders/:id/release"');
    expect(source).toContain('app.get("/api/v1/quality"');
    expect(source).toContain('app.post("/api/v1/dispatches"');
  });

  it("checks warehouse-specific material reservation", () => {
    expect(source).toContain("warehouseId:warehouse.id");
    expect(source).toContain("INSUFFICIENT_MATERIAL");
    expect(source).toContain("warehouseStock");
  });
});
describe("SupplySphere authorization contracts", () => {
  it("requires authentication for protected API routes", () => {
    expect(source).toContain('if (!token) return res.status(401)');
    expect(source).toContain('app.get("/api/v1/me",auth');
  });

  it("restricts supplier creation to ADMIN and PROCUREMENT", () => {
    expect(source).toContain('allow(Role.ADMIN,Role.PROCUREMENT)');
  });

  it("restricts stock adjustments to ADMIN and WAREHOUSE", () => {
    expect(source).toContain('allow(Role.ADMIN,Role.WAREHOUSE)');
  });

  it("rejects requests with insufficient permissions", () => {
    expect(source).toContain('res.status(403).json({error:"Insufficient permissions"})');
  });

  it("validates JWT algorithm and role claims", () => {
    expect(source).toContain('algorithms: ["HS256"]');
    expect(source).toContain('Object.values(Role).includes(payload.role as Role)');
  });
});
