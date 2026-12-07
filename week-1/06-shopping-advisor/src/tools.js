import { tool } from "langchain";
import { z } from "zod";
import { calculateBundle, checkStock, filterProducts, searchProduct } from "./catalog.js";

const productName = z.string().trim().min(1).max(80).describe("Product name as the shopper wrote it, e.g. 'MacBook Air'");

export const searchProductTool = tool(async ({ productName }) => JSON.stringify(searchProduct(productName)), {
  name: "search_product",
  description:
    "EXACT LOOKUP of ONE store product by name: returns its price (INR), category, RAM, stock and purchasableNow. " +
    "Use for 'price of X' or 'details of X'. Not for browsing by budget (use filter_products) and not for external prices. " +
    "May return {ambiguous:true, candidates} - then ask the shopper which product they mean.",
  schema: z.object({ productName }),
});

export const filterProductsTool = tool(async (args) => JSON.stringify(filterProducts(args)), {
  name: "filter_products",
  description:
    "FILTER store products by category with an optional inclusive maximum price (INR) and optional minimum RAM in GB. " +
    "Returns every match INCLUDING out-of-stock ones, each with stock, availability and purchasableNow. " +
    "Categories: laptop, accessories. Use for 'laptops under X' or 'recommend a 16GB laptop'. " +
    "Only recommend products with purchasableNow:true as buyable now. Products without RAM never match a RAM filter.",
  schema: z.object({
    category: z.string().trim().min(1).max(40).describe("Product category, e.g. laptop or accessories"),
    maxPrice: z.number().nonnegative().finite().optional().describe("Inclusive maximum price in INR"),
    minRamGB: z.number().int().positive().max(128).optional().describe("Minimum RAM in GB, e.g. 16"),
  }),
});

export const checkStockTool = tool(async ({ productName }) => JSON.stringify(checkStock(productName)), {
  name: "check_stock",
  description:
    "AVAILABILITY check for ONE store product: stock count, in_stock/out_of_stock and purchasableNow. " +
    "Use for 'is X available / in stock'. It does not give prices or specifications.",
  schema: z.object({ productName }),
});

export const calculateBundlePriceTool = tool(async (args) => JSON.stringify(calculateBundle(args)), {
  name: "calculate_bundle_price",
  description:
    "BUNDLE MATHS: combined store price of several selected products with quantities, checked against an optional budget (INR). " +
    "Returns line totals, total, withinBudget, remaining or overBy, and items that are out of stock or unknown. " +
    "ALWAYS use this for combined budgets instead of adding numbers yourself. Look products up first if you need to choose them.",
  schema: z.object({
    items: z
      .array(z.object({ productName, quantity: z.number().int().min(1).max(20).describe("Units wanted, 1 to 20") }))
      .min(1)
      .max(10),
    budget: z.number().nonnegative().finite().optional().describe("Total budget in INR"),
  }),
});

export const storeTools = [searchProductTool, filterProductsTool, checkStockTool, calculateBundlePriceTool];
