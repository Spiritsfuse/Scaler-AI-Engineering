import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS } from "../src/data/products.js";
import {
  calculateBundle, checkStock, filterProducts, formatInr, normaliseName, parseRamGB, searchProduct,
} from "../src/catalog.js";

const names = (r) => r.products.map((p) => p.name);

test("catalogue is frozen", () => {
  assert.equal(Object.isFrozen(PRODUCTS), true);
  assert.equal(Object.isFrozen(PRODUCTS[0]), true);
  assert.equal(PRODUCTS.length, 6);
});

test("normaliseName and parseRamGB", () => {
  assert.equal(normaliseName("  MacBook-Air!  "), "macbook air");
  assert.equal(normaliseName("Mac   Book"), "mac book");
  assert.equal(parseRamGB("16GB"), 16);
  assert.equal(parseRamGB("8 gb"), 8);
  assert.equal(parseRamGB(undefined), undefined);
  assert.equal(parseRamGB("lots"), undefined);
  assert.equal(formatInr(55000), "INR 55,000");
});

test("searchProduct: MacBook Air costs 90000 (case/space insensitive)", () => {
  const r = searchProduct("  macbook   AIR ");
  assert.equal(r.found, true);
  assert.equal(r.product.price, 90000);
  assert.equal(r.product.priceFormatted, "INR 90,000");
});

test("searchProduct: unique partial match, unknown, and ambiguous", () => {
  assert.equal(searchProduct("vivobook").product.name, "ASUS Vivobook");
  assert.equal(searchProduct("macbook").product.name, "MacBook Air");
  assert.deepEqual(searchProduct("book").candidates, ["ASUS Vivobook", "MacBook Air"]); // "book" is ambiguous
  const unknown = searchProduct("iPhone 15");
  assert.equal(unknown.found, false);
  assert.equal(unknown.availableProducts.length, 6);
  const ambiguous = searchProduct("e"); // several names contain "e"
  assert.equal(ambiguous.found, false);
  assert.equal(ambiguous.ambiguous, true);
  assert.ok(ambiguous.candidates.length > 1);
  assert.equal(searchProduct("").found, false);
});

test("filterProducts: laptops <= 60000 are Lenovo, ASUS and Dell; Dell is out of stock", () => {
  const r = filterProducts({ category: "laptops", maxPrice: 60000 });
  assert.deepEqual(names(r), ["Lenovo IdeaPad", "ASUS Vivobook", "Dell Inspiron"]);
  const dell = r.products.find((p) => p.name === "Dell Inspiron");
  assert.equal(dell.availability, "out_of_stock");
  assert.equal(dell.purchasableNow, false);
  assert.equal(r.purchasableCount, 2);
  assert.equal(r.outOfStockCount, 1);
  assert.equal(r.appliedFilters.maxPrice, 60000);
});

test("filterProducts: maxPrice is inclusive", () => {
  assert.ok(names(filterProducts({ category: "laptop", maxPrice: 55000 })).includes("ASUS Vivobook"));
  assert.ok(!names(filterProducts({ category: "laptop", maxPrice: 54999 })).includes("ASUS Vivobook"));
});

test("filterProducts: 16GB within 60000 -> ASUS (in stock) and Dell (out of stock)", () => {
  const r = filterProducts({ category: "laptop", maxPrice: 60000, minRamGB: 16 });
  assert.deepEqual(names(r), ["ASUS Vivobook", "Dell Inspiron"]);
  assert.deepEqual(r.products.map((p) => p.purchasableNow), [true, false]);
});

test("filterProducts: RAM requirement nobody meets returns an empty list, not an error", () => {
  const r = filterProducts({ category: "laptop", minRamGB: 32 });
  assert.equal(r.found, true);
  assert.equal(r.totalMatches, 0);
});

test("filterProducts: DECISION - accessories have no RAM, so a RAM filter excludes them", () => {
  assert.equal(filterProducts({ category: "accessories", minRamGB: 8 }).totalMatches, 0);
  assert.equal(filterProducts({ category: "accessory" }).totalMatches, 2); // plural tolerance
});

test("filterProducts: unknown category", () => {
  const r = filterProducts({ category: "phones" });
  assert.equal(r.found, false);
  assert.deepEqual(r.knownCategories, ["laptop", "accessories"]);
});

test("checkStock", () => {
  const dell = checkStock("Dell Inspiron");
  assert.equal(dell.stock, 0);
  assert.equal(dell.availability, "out_of_stock");
  assert.equal(dell.purchasableNow, false);
  assert.equal(checkStock("Logitech Mouse").purchasableNow, true);
  assert.equal(checkStock("Nokia 3310").found, false);
});

test("calculateBundle: ASUS + mouse + keyboard equals 60000 budget (inclusive)", () => {
  const r = calculateBundle({
    items: [
      { productName: "ASUS Vivobook", quantity: 1 },
      { productName: "Logitech Mouse", quantity: 1 },
      { productName: "Mechanical Keyboard", quantity: 1 },
    ],
    budget: 60000,
  });
  assert.equal(r.total, 60000);
  assert.equal(r.withinBudget, true);
  assert.equal(r.remaining, 0);
  assert.equal(r.purchasableNow, true);
});

test("calculateBundle: Dell bundle is over budget and flags the out-of-stock item", () => {
  const r = calculateBundle({
    items: [
      { productName: "Dell Inspiron", quantity: 1 },
      { productName: "Logitech Mouse", quantity: 2 },
      { productName: "Gaming Chair", quantity: 1 },
    ],
    budget: 60000,
  });
  assert.equal(r.total, 63000);
  assert.equal(r.withinBudget, false);
  assert.equal(r.overBy, 3000);
  assert.deepEqual(r.unavailableItems.map((i) => i.name), ["Dell Inspiron"]);
  assert.deepEqual(r.unknownItems.map((i) => i.requested), ["Gaming Chair"]);
  assert.equal(r.purchasableNow, false);
});

test("calculateBundle: quantity above stock is flagged; no budget means no verdict", () => {
  const r = calculateBundle({ items: [{ productName: "MacBook Air", quantity: 4 }] });
  assert.equal(r.lineItems[0].enoughStock, false);
  assert.equal(r.total, 360000);
  assert.equal("withinBudget" in r, false);
});
