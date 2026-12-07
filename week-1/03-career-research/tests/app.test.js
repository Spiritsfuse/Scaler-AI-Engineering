import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createCareerAgent } from "../src/agent/careerAgent.js";
import { SEARCH_UNAVAILABLE_MESSAGE } from "../src/agent/guards.js";
import { ScriptedChatModel, silentLogger, memoryLogger, toolResults } from "./helpers/scriptedModel.js";
import { fakeSearchTool, GOOD_RESULTS, TAVILY_ERROR, NO_RESULTS } from "./helpers/fakeSearch.js";

const VALID = {
  targetRole: "Backend Developer",
  currentSkills: ["JavaScript", "Node.js", "Express", "MongoDB"],
  experienceLevel: "Fresher",
  location: "India",
};
const SEARCH = { toolCalls: [{ name: "tavily_search", args: { query: "backend developer fresher India 2026" } }] };
const ANSWER = `1. Current market requirements (from search)
Node.js and SQL are repeated (https://jobs.example.com/backend-india).
2. Existing strengths
3. Skill gaps and priorities
4. 4-week learning roadmap
Week 1: SQL
Week 2: REST
Week 3: Testing
Week 4: Deploy
Week 5: Docker
Week 6: Review
5. Project recommendations
6. Sources
- https://jobs.example.com/backend-india/`;

async function start(model, search, logger = silentLogger) {
  const agent = createCareerAgent({ model, tools: [search], logger });
  const server = await new Promise((resolve) => {
    const s = createApp({ agent, logger }).listen(0, () => resolve(s));
  });
  const url = `http://127.0.0.1:${server.address().port}/career/analyze`;
  const post = async (body, raw = false) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { server, post };
}

describe("validation (model must never be called on 400)", () => {
  let ctx, model;
  before(async () => {
    model = new ScriptedChatModel([]);
    ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
  });
  after(() => ctx.server.close());

  const cases = [
    ["missing targetRole", { ...VALID, targetRole: undefined }],
    ["blank targetRole", { ...VALID, targetRole: "  " }],
    ["missing location", { ...VALID, location: undefined }],
    ["missing experienceLevel", { ...VALID, experienceLevel: undefined }],
    ["missing currentSkills", { ...VALID, currentSkills: undefined }],
    ["currentSkills not an array", { ...VALID, currentSkills: "React" }],
    ["currentSkills with a number", { ...VALID, currentSkills: ["React", 5] }],
    ["currentSkills with a blank string", { ...VALID, currentSkills: ["React", "  "] }],
    ["too many skills", { ...VALID, currentSkills: Array.from({ length: 31 }, (_, i) => `s${i}`) }],
    ["weeksAvailable 0", { ...VALID, weeksAvailable: 0 }],
    ["weeksAvailable 13", { ...VALID, weeksAvailable: 13 }],
    ["weeksAvailable 2.5", { ...VALID, weeksAvailable: 2.5 }],
    ["weeksAvailable string", { ...VALID, weeksAvailable: "6" }],
  ];
  for (const [name, body] of cases) {
    test(`400 for ${name}`, async () => {
      const seen = model.seen.length;
      const res = await ctx.post(body);
      assert.equal(res.status, 400);
      assert.equal(model.seen.length, seen);
    });
  }

  test("400 for malformed JSON", async () => {
    assert.equal((await ctx.post("{oops", true)).status, 400);
  });
});

describe("successful flow", () => {
  test("empty currentSkills is accepted; response has only `response`; search was logged", async () => {
    const logger = memoryLogger();
    const search = fakeSearchTool(GOOD_RESULTS);
    const model = new ScriptedChatModel([
      SEARCH,
      (messages) => {
        assert.match(toolResults(messages)[0], /jobs\.example\.com/);
        return { text: ANSWER };
      },
    ]);
    const ctx = await start(model, search, logger);
    try {
      const res = await ctx.post({ ...VALID, currentSkills: [] });
      assert.equal(res.status, 200);
      assert.deepEqual(Object.keys(res.body), ["response"]);
      assert.match(res.body.response, /1\. Current market requirements/);
      assert.match(res.body.response, /6\. Sources/);
      assert.equal(search.calls.length, 1);
      assert.ok(logger.lines.some((l) => /\[career\].*TOOL tavily_search called with/.test(l)));
    } finally {
      ctx.server.close();
    }
  });

  test("weeksAvailable 6 puts a 6-week roadmap in the prompt; default is 4", async () => {
    const model = new ScriptedChatModel([SEARCH, { text: ANSWER }, SEARCH, { text: ANSWER }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      assert.equal((await ctx.post({ ...VALID, weeksAvailable: 6 })).status, 200);
      assert.equal((await ctx.post(VALID)).status, 200);
      const userText = (turn) => JSON.stringify(model.seen[turn]);
      assert.match(userText(0), /6-week learning roadmap/);
      assert.match(userText(2), /4-week learning roadmap/);
      assert.match(userText(0), /<<<PROFILE/);
    } finally {
      ctx.server.close();
    }
  });
});

describe("code-enforced grounding rules", () => {
  test("fabricated link is removed, retrieved links are kept", async () => {
    const text = `${ANSWER}\nAlso https://made-up.example.net/jobs and https://careers.example.org/guide.`;
    const model = new ScriptedChatModel([SEARCH, { text }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      const { status, body } = await ctx.post(VALID);
      assert.equal(status, 200);
      assert.ok(!body.response.includes("made-up.example.net"));
      assert.match(body.response, /\[link removed: not returned by search\]/);
      assert.match(body.response, /https:\/\/jobs\.example\.com\/backend-india\//);
      assert.match(body.response, /https:\/\/careers\.example\.org\/guide\./);
    } finally {
      ctx.server.close();
    }
  });

  test("sources are appended when the answer has no retrieved URL", async () => {
    const model = new ScriptedChatModel([SEARCH, { text: "1. Current market requirements\nNode.js is common.\nWeek 1: a\nWeek 2: b\nWeek 3: c\nWeek 4: d" }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      const { body } = await ctx.post(VALID);
      assert.match(body.response, /Sources \(retrieved by search\):\n- https:\/\/jobs\.example\.com\/backend-india\//);
    } finally {
      ctx.server.close();
    }
  });

  for (const [name, result] of [
    ["Tavily error returned as data", TAVILY_ERROR],
    ["Tavily zero results", NO_RESULTS],
    ["search tool throws", new Error("network down\n    at stack frame")],
  ]) {
    test(`502 and model text discarded: ${name}`, async () => {
      const logger = memoryLogger();
      const model = new ScriptedChatModel([SEARCH, { text: "SECRET-ROADMAP invented market claims" }]);
      const ctx = await start(model, fakeSearchTool(result), logger);
      try {
        const res = await ctx.post(VALID);
        assert.equal(res.status, 502);
        assert.deepEqual(res.body, { error: SEARCH_UNAVAILABLE_MESSAGE });
        assert.doesNotMatch(JSON.stringify(res.body), /SECRET-ROADMAP/);
        assert.ok(logger.lines.some((l) => /502 no roadmap/.test(l)));
      } finally {
        ctx.server.close();
      }
    });
  }

  test("502 when the model never calls search", async () => {
    const model = new ScriptedChatModel([{ text: "SECRET-ROADMAP from memory" }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      const res = await ctx.post(VALID);
      assert.equal(res.status, 502);
      assert.doesNotMatch(JSON.stringify(res.body), /SECRET-ROADMAP/);
    } finally {
      ctx.server.close();
    }
  });
});

describe("upstream failures", () => {
  test("502 when the model throws, without leaking details", async () => {
    const model = new ScriptedChatModel([{ throw: new Error("quota exceeded: internal-detail") }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      const res = await ctx.post(VALID);
      assert.equal(res.status, 502);
      assert.doesNotMatch(JSON.stringify(res.body), /internal-detail/);
    } finally {
      ctx.server.close();
    }
  });

  test("502 when the final answer is empty", async () => {
    const model = new ScriptedChatModel([SEARCH, { text: "" }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      assert.equal((await ctx.post(VALID)).status, 502);
    } finally {
      ctx.server.close();
    }
  });
});

describe("roadmap completeness (code-enforced)", () => {
  const PARTIAL = "1. Current market requirements (from search)\n4. 4-week learning roadmap\nWeek 1: SQL\n5. Project recommendations";

  test("an incomplete roadmap triggers exactly one retry, which can succeed", async () => {
    const model = new ScriptedChatModel([SEARCH, { text: PARTIAL }, SEARCH, { text: ANSWER }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      const { status, body } = await ctx.post(VALID);
      assert.equal(status, 200);
      assert.match(body.response, /Week 4: Deploy/);
      assert.equal(model.seen.length, 4);
    } finally {
      ctx.server.close();
    }
  });

  test("a roadmap still incomplete after the retry returns 502", async () => {
    const model = new ScriptedChatModel([SEARCH, { text: PARTIAL }, SEARCH, { text: PARTIAL }]);
    const ctx = await start(model, fakeSearchTool(GOOD_RESULTS));
    try {
      const { status, body } = await ctx.post(VALID);
      assert.equal(status, 502);
      assert.doesNotMatch(JSON.stringify(body), /Week 1/);
    } finally {
      ctx.server.close();
    }
  });
});
