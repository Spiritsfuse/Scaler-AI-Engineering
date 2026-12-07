import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateBundlePriceTool, checkStockTool, filterProductsTool, searchProductTool,
} from "../src/tools.js";

test("valid invocations return JSON strings", async () => {
  const search = JSON.parse(await searchProductTool.invoke({ productName: "MacBook Air" }));
  assert.equal(search.product.price, 90000);
  const filtered = JSON.parse(await filterProductsTool.invoke({ category: "laptop", maxPrice: 60000, minRamGB: 16 }));
  assert.equal(filtered.totalMatches, 2);
  assert.equal(JSON.parse(await checkStockTool.invoke({ productName: "Dell Inspiron" })).availability, "out_of_stock");
  const bundle = JSON.parse(await calculateBundlePriceTool.invoke({
    items: [{ productName: "Logitech Mouse", quantity: 2 }],
    budget: 5000,
  }));
  assert.equal(bundle.total, 3000);
  assert.equal(bundle.withinBudget, true);
});

test("optional fields may be omitted", async () => {
  assert.equal(JSON.parse(await filterProductsTool.invoke({ category: "laptop" })).totalMatches, 4);
});

for (const [name, t, args] of [
  ["negative maxPrice", filterProductsTool, { category: "laptop", maxPrice: -1 }],
  ["zero minRamGB", filterProductsTool, { category: "laptop", minRamGB: 0 }],
  ["fractional minRamGB", filterProductsTool, { category: "laptop", minRamGB: 8.5 }],
  ["minRamGB above 128", filterProductsTool, { category: "laptop", minRamGB: 256 }],
  ["missing category", filterProductsTool, {}],
  ["blank product name", searchProductTool, { productName: "  " }],
  ["non-string product name", checkStockTool, { productName: 5 }],
  ["bundle quantity 0", calculateBundlePriceTool, { items: [{ productName: "Logitech Mouse", quantity: 0 }] }],
  ["bundle quantity 21", calculateBundlePriceTool, { items: [{ productName: "Logitech Mouse", quantity: 21 }] }],
  ["bundle empty items", calculateBundlePriceTool, { items: [] }],
  ["bundle negative budget", calculateBundlePriceTool, { items: [{ productName: "Logitech Mouse", quantity: 1 }], budget: -5 }],
]) {
  test(`invalid args rejected: ${name}`, async () => {
    await assert.rejects(() => t.invoke(args));
  });
}
