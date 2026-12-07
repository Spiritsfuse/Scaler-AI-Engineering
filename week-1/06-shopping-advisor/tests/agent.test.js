import { test } from "node:test";
import assert from "node:assert/strict";
import { tool } from "langchain";
import { z } from "zod";
import { createShoppingAgent, SYSTEM_PROMPT } from "../src/agent/shoppingAgent.js";
import { SEARCH_FAILED_NOTE, normaliseUrl, stripUnverifiedLinks } from "../src/agent/guards.js";
import { createSearchTool } from "../src/tavily.js";
import { ScriptedChatModel, toolResults, memoryLogger, silentLogger } from "./helpers/scriptedModel.js";

const GOOD = {
  query: "ASUS Vivobook price",
  results: [{ title: "Vivobook", url: "https://www.example-shop.com/asus-vivobook", content: "Vivobook 15 from INR 52,990" }],
};

/** Offline stand-in for tavily_search that records its calls. */
function fakeSearch(payload) {
  const calls = [];
  const t = tool(async (args) => (calls.push(args), JSON.stringify(payload)), {
    name: "tavily_search",
    description: "Search the web",
    schema: z.object({ query: z.string() }),
  });
  return { t, calls };
}

const make = (model, searchTool, logger = silentLogger) => createShoppingAgent({ model, searchTool, logger });

test("system prompt keeps catalogue facts out and states the key rules", () => {
  assert.doesNotMatch(SYSTEM_PROMPT, /90000|45000/);
  for (const phrase of ["store price", "online (", "purchasableNow:false", "calculate_bundle_price", "like-for-like"]) {
    assert.ok(SYSTEM_PROMPT.includes(phrase), phrase);
  }
});

test("internal-only flow never calls tavily_search", async () => {
  const search = fakeSearch(GOOD);
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "search_product", args: { productName: "MacBook Air" } }] },
    (m) => {
      assert.match(toolResults(m)[0], /90000/);
      return { text: "The MacBook Air store price is INR 90,000." };
    },
  ]);
  const { text, toolCalls } = await make(model, search.t).ask("Price of MacBook Air?");
  assert.equal(text, "The MacBook Air store price is INR 90,000.");
  assert.deepEqual(toolCalls.map((c) => c.name), ["search_product"]);
  assert.equal(search.calls.length, 0);
});

test("general knowledge question is answered with no tools", async () => {
  const model = new ScriptedChatModel([{ text: "An operating system manages hardware and software." }]);
  const { toolCalls } = await make(model, fakeSearch(GOOD).t).ask("What is an operating system?");
  assert.equal(toolCalls.length, 0);
});

test("multi-lookup flow: filter then bundle maths, several tool calls", async () => {
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "filter_products", args: { category: "laptop", maxPrice: 60000 } }, { name: "filter_products", args: { category: "accessories" } }] },
    { toolCalls: [{ name: "calculate_bundle_price", args: { items: [{ productName: "ASUS Vivobook", quantity: 1 }, { productName: "Logitech Mouse", quantity: 1 }], budget: 60000 } }] },
    (m) => {
      assert.match(toolResults(m).at(-1), /"total":56500/);
      return { text: "ASUS Vivobook plus Logitech Mouse is INR 56,500, within budget." };
    },
  ]);
  const { toolCalls } = await make(model, fakeSearch(GOOD).t).ask("Laptop and accessories within INR 60,000");
  assert.deepEqual(toolCalls.map((c) => c.name), ["filter_products", "filter_products", "calculate_bundle_price"]);
});

test("comparison flow: search_product then tavily_search; real returned link is kept", async () => {
  const search = fakeSearch(GOOD);
  const logger = memoryLogger();
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "search_product", args: { productName: "ASUS Vivobook" } }] },
    { toolCalls: [{ name: "tavily_search", args: { query: "ASUS Vivobook 16GB price India" } }] },
    { text: "Store price INR 55,000. Online (example-shop): about INR 52,990 (https://www.example-shop.com/asus-vivobook). Exact model may differ, so this is not like-for-like." },
  ]);
  const { text, toolCalls } = await make(model, search.t, logger).ask("Compare ASUS Vivobook with online prices");
  assert.deepEqual(toolCalls.map((c) => c.name), ["search_product", "tavily_search"]);
  assert.match(text, /https:\/\/www\.example-shop\.com\/asus-vivobook\)/);
  assert.doesNotMatch(text, /link removed/);
  assert.ok(logger.lines.some((l) => /guard: removed 0 link/.test(l)));
});

test("URL guard strips a fabricated link and keeps the real one", async () => {
  const logger = memoryLogger();
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "tavily_search", args: { query: "asus vivobook" } }] },
    { text: "See https://WWW.example-shop.com/asus-vivobook/#top and https://fake-store.example/deal." },
  ]);
  const { text } = await make(model, fakeSearch(GOOD).t, logger).ask("online price of asus vivobook");
  assert.match(text, /example-shop\.com\/asus-vivobook\/#top/i);
  assert.match(text, /\[link removed: not returned by search\]\./);
  assert.doesNotMatch(text, /fake-store/);
  assert.ok(logger.lines.some((l) => /guard: removed 1 link/.test(l)));
});

test("a link with no search at all is removed", async () => {
  const model = new ScriptedChatModel([{ text: "Buy at https://made-up.example/x" }]);
  const { text } = await make(model, fakeSearch(GOOD).t).ask("hi");
  assert.equal(text, "Buy at [link removed: not returned by search]");
});

for (const [name, payload] of [
  ["error-as-data", { error: "Invalid API key" }],
  ["empty results", { query: "x", results: [] }],
]) {
  test(`tavily ${name} is judged a failure: note appended, links removed, still returns text`, async () => {
    const logger = memoryLogger();
    const model = new ScriptedChatModel([
      { toolCalls: [{ name: "tavily_search", args: { query: "asus vivobook" } }] },
      { text: "Store price is INR 55,000. Online: https://fake.example/p" },
    ]);
    const { text, toolCalls } = await make(model, fakeSearch(payload).t, logger).ask("compare asus vivobook online");
    assert.equal(toolCalls[0].ok, true); // the tool did not throw; the failure is in the data
    assert.ok(text.endsWith(SEARCH_FAILED_NOTE));
    assert.doesNotMatch(text, /fake\.example/);
    assert.ok(logger.lines.some((l) => /all 1 tavily_search call\(s\) failed/.test(l)));
  });
}

test("note is NOT appended when at least one search succeeded", async () => {
  let n = 0;
  const t = tool(async () => JSON.stringify(n++ === 0 ? { error: "boom" } : GOOD), {
    name: "tavily_search", description: "s", schema: z.object({ query: z.string() }),
  });
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "tavily_search", args: { query: "a" } }] },
    { toolCalls: [{ name: "tavily_search", args: { query: "b" } }] },
    { text: "Online price found." },
  ]);
  const { text } = await make(model, t).ask("compare");
  assert.match(text, /^Online price found\.\n\nSources \(retrieved by search\):\n- https?:/);
  assert.doesNotMatch(text, /search failed/);
});

test("invalid tool arguments become a short error, not a stack trace", async () => {
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "filter_products", args: { category: "laptop", maxPrice: -5 } }] },
    (m) => {
      assert.doesNotMatch(toolResults(m)[0], /\n\s+at /);
      return { text: "Sorry, that budget is not valid." };
    },
  ]);
  const { toolCalls } = await make(model, fakeSearch(GOOD).t).ask("laptops under -5");
  assert.equal(toolCalls[0].ok, false);
});

test("guard helpers: url normalisation and punctuation handling", () => {
  assert.equal(normaliseUrl("HTTPS://Example.com/a/#x"), "https://example.com/a");
  const { text, removed } = stripUnverifiedLinks("(https://a.com/x), https://b.com.", ["https://a.com/x/"]);
  assert.equal(text, "(https://a.com/x), [link removed: not returned by search].");
  assert.equal(removed, 1);
});

test("SIMULATE_SEARCH_FAILURE stand-in returns an error body under the same tool name", async () => {
  const t = createSearchTool({ tavilyApiKey: "unused", simulateFailure: true, logger: silentLogger });
  assert.equal(t.name, "tavily_search");
  assert.match(await t.invoke({ query: "x" }), /Simulated search failure/);
  const real = createSearchTool({ tavilyApiKey: "unused" });
  assert.equal(real.name, "tavily_search");
});
