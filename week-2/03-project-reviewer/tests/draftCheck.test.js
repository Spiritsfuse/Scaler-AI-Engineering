import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { checkDraft } from "../src/services/draftCheck.js";
import { GOOD_DRAFT } from "./helpers.js";

const criteria = [{ name: "Functionality" }, { name: "Validation" }];

describe("draft post-checks", () => {
  test("a clean draft has no warnings", () => {
    assert.deepEqual(checkDraft(GOOD_DRAFT, criteria), []);
  });

  for (const text of ["Score: 8/10", "Overall grade of 85", "I would give 7/10", "Mark: 40", "Grade: B+"]) {
    test(`flags numeric grade: ${text}`, () => {
      const w = checkDraft(`Functionality Validation ${text}`, criteria);
      assert.ok(w.some((x) => /numeric grade/.test(x)), JSON.stringify(w));
    });
  }

  for (const text of ["I ran the tests and they pass", "We executed the code", "after running the app", "I cloned the repository", "I have reviewed the repository"]) {
    test(`flags claimed execution: ${text}`, () => {
      const w = checkDraft(`Functionality Validation ${text}`, criteria);
      assert.ok(w.some((x) => /ran code/.test(x)), JSON.stringify(w));
    });
  }

  test("does not flag attribution to the student or ordinary prose", () => {
    const text = "Functionality Validation. The student reports that the tests passed; this cannot be verified. 3 of the 5 requirements are described.";
    assert.deepEqual(checkDraft(text, criteria), []);
  });

  test("flags a criterion the draft never mentions", () => {
    const w = checkDraft("Criterion: Functionality only", criteria);
    assert.deepEqual(w, ['The draft does not appear to address the criterion "Validation".']);
  });
});
