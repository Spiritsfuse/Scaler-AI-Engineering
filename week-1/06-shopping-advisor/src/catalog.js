import { PRODUCTS } from "./data/products.js";

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Formats a number as store currency, e.g. 55000 -> "INR 55,000". */
export function formatInr(amount) {
  return `INR ${inr.format(amount)}`;
}

/** Lower-case, strip everything except letters and digits, collapse spaces. */
export function normaliseName(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "16GB" -> 16. Returns undefined when RAM is absent or not parseable. */
export function parseRamGB(ram) {
  if (typeof ram !== "string") return undefined;
  const match = /^\s*(\d+(?:\.\d+)?)\s*gb\s*$/i.exec(ram);
  return match ? Number(match[1]) : undefined;
}

function describe(product) {
  const inStock = product.stock > 0;
  const view = {
    name: product.name,
    category: product.category,
    price: product.price,
    priceFormatted: formatInr(product.price),
    stock: product.stock,
    availability: inStock ? "in_stock" : "out_of_stock",
    purchasableNow: inStock,
  };
  if (product.ram !== undefined) view.ram = product.ram;
  return view;
}

const availableProducts = (products) => products.map((p) => p.name);

/** Resolves a name to one product: exact normalised match, else unique partial match. */
function resolve(productName, products) {
  const wanted = normaliseName(productName);
  if (!wanted) {
    return { found: false, message: "No product name was given.", availableProducts: availableProducts(products) };
  }
  const exact = products.find((p) => normaliseName(p.name) === wanted);
  if (exact) return { found: true, product: exact };

  const partial = products.filter((p) => {
    const name = normaliseName(p.name);
    return name.includes(wanted) || wanted.includes(name);
  });
  if (partial.length === 1) return { found: true, product: partial[0] };
  if (partial.length > 1) {
    return {
      found: false,
      ambiguous: true,
      message: `"${productName}" matches several products. Ask the shopper which one they mean.`,
      candidates: availableProducts(partial),
    };
  }
  return {
    found: false,
    message: `No product named "${productName}" exists in the store catalogue.`,
    availableProducts: availableProducts(products),
  };
}

export function searchProduct(productName, products = PRODUCTS) {
  const r = resolve(productName, products);
  return r.found ? { found: true, product: describe(r.product) } : r;
}

export function checkStock(productName, products = PRODUCTS) {
  const r = resolve(productName, products);
  if (!r.found) return r;
  const { name, stock, availability, purchasableNow } = describe(r.product);
  return { found: true, product: name, stock, availability, purchasableNow };
}

const singular = (word) => (word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.endsWith("s") ? word.slice(0, -1) : word);

/**
 * Deterministic filter. Category tolerates plurals (laptops -> laptop, accessory -> accessories).
 * maxPrice is inclusive. minRamGB excludes products with no RAM field (so accessories never match it).
 * Out-of-stock products are RETURNED (flagged purchasableNow:false) so the advisor can disclose them.
 */
export function filterProducts({ category, maxPrice, minRamGB } = {}, products = PRODUCTS) {
  const wanted = singular(normaliseName(category));
  const known = [...new Set(products.map((p) => p.category))];
  const match = known.find((c) => singular(normaliseName(c)) === wanted);
  if (!match) {
    return { found: false, message: `Unknown category "${category}".`, knownCategories: known };
  }

  const matches = products
    .filter((p) => p.category === match)
    .filter((p) => maxPrice === undefined || p.price <= maxPrice)
    .filter((p) => {
      if (minRamGB === undefined) return true;
      const ram = parseRamGB(p.ram);
      return ram !== undefined && ram >= minRamGB;
    })
    .map(describe);

  const purchasable = matches.filter((p) => p.purchasableNow).length;
  return {
    found: true,
    appliedFilters: { category: match, maxPrice: maxPrice ?? null, minRamGB: minRamGB ?? null },
    totalMatches: matches.length,
    purchasableCount: purchasable,
    outOfStockCount: matches.length - purchasable,
    products: matches,
  };
}

/** BONUS: combined price of selected products and quantities, checked against an optional budget. */
export function calculateBundle({ items, budget } = {}, products = PRODUCTS) {
  const lineItems = [];
  const unknownItems = [];
  const unavailableItems = [];

  for (const { productName, quantity } of items ?? []) {
    const r = resolve(productName, products);
    if (!r.found) {
      unknownItems.push({ requested: productName, ...(r.ambiguous ? { candidates: r.candidates } : {}) });
      continue;
    }
    const p = r.product;
    const enoughStock = p.stock >= quantity;
    const line = {
      name: p.name,
      unitPrice: p.price,
      quantity,
      lineTotal: p.price * quantity,
      availability: p.stock > 0 ? "in_stock" : "out_of_stock",
      enoughStock,
    };
    lineItems.push(line);
    if (!enoughStock) unavailableItems.push({ name: p.name, requested: quantity, stock: p.stock });
  }

  const total = lineItems.reduce((sum, l) => sum + l.lineTotal, 0);
  const result = {
    currency: "INR",
    lineItems,
    total,
    totalFormatted: formatInr(total),
    unavailableItems,
    unknownItems,
    purchasableNow: unavailableItems.length === 0 && unknownItems.length === 0 && lineItems.length > 0,
  };
  if (budget !== undefined) {
    result.budget = budget;
    result.withinBudget = total <= budget;
    if (total <= budget) result.remaining = budget - total;
    else result.overBy = total - budget;
  }
  return result;
}
