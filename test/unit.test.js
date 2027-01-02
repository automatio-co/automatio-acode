const test = require("node:test");
const assert = require("node:assert/strict");
const { errorText, taskText, searchText, buildGoal, escapeHtml, MAX_GOAL, MARKER_RULE, CHINESE, EARLY, t, useLanguage } = require("../main.js");
const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../main.js"), "utf8");

test("an error shows the reason and what fixes it, once", () => {
  assert.equal(errorText(402, { error: "No credits left.", remedy: { action: "Add credits." } }), "No credits left. Add credits.");
  assert.equal(errorText(403, { error: "Not allowed.", remedy: { action: "Not allowed." } }), "Not allowed.");
  assert.equal(errorText(400, { error: { message: "Bad." } }), "Bad.");
  assert.match(errorText(401, { error: "x" }), /does not accept this API key/);
  assert.equal(errorText(502, null), "Automatio answered with error 502.");
});

test("a task says what happened in every state", () => {
  assert.deepEqual(taskText({ status: "completed", result: "Hi" }), { answer: "Hi", note: "" });
  assert.match(taskText({ status: "completed", result: "Half", stoppedEarly: "credit_limit" }).note, /credit limit/);
  assert.match(taskText({ status: "completed", result: "Half", stoppedEarly: "new" }).note, /ended early/);
  assert.match(taskText({ status: "awaiting_input" }).note, /automatio\.ai/);
  assert.match(taskText({ status: "failed" }).note, /failed/);
  assert.match(taskText({ status: "cancelled" }).note, /stopped/);
  assert.match(taskText({ status: "completed", resultWithheld: "google_data" }).note, /Google data/);
  assert.match(taskText({ status: "completed", result: "" }).note, /without an answer/);
});

test("a remark before the text is shown apart and never inserted", () => {
  const done = (result) => taskText({ status: "completed", result });
  assert.deepEqual(done("I have the facts.\n\n=== TEXT ===\n\nlet x = 1;\n"), { answer: "let x = 1;", note: "I have the facts." });
  assert.deepEqual(done("Title\n===\n\nText"), { answer: "Title\n===\n\nText", note: "" });
  assert.deepEqual(done("All of it\n\n=== TEXT ==="), { answer: "All of it", note: "" });
});

test("search results are plain lines", () => {
  assert.equal(searchText({ results: [{ title: "A", url: "https://a.example", description: "d" }, { url: "https://b.example" }, {}] }), "A\nhttps://a.example\nd\n\nhttps://b.example\nhttps://b.example");
  assert.equal(searchText({ results: [] }), "Nothing found.");
  assert.equal(searchText(null), "Nothing found.");
});

test("the question comes first and the whole stays within the API's limit", () => {
  assert.equal(buildGoal(" Explain ", null), `Explain\n\n${MARKER_RULE}`);
  assert.equal(buildGoal("Explain", { label: "Selected text from a.js", text: "let x" }), `Explain\n\n${MARKER_RULE}\n\nSelected text from a.js:\nlet x`);
  const long = buildGoal("Explain", { label: "The file b.js", text: "y".repeat(40000) });
  assert.equal(long.length, MAX_GOAL);
  assert.ok(long.startsWith(`Explain\n\n${MARKER_RULE}\n\nThe file b.js:\ny`));
  assert.equal(buildGoal("q".repeat(30000), { label: "l", text: "t" }).length, MAX_GOAL);
});

test("text for a dialog cannot carry markup", () => {
  assert.equal(escapeHtml("<img src=x onerror='1'>&"), "&#60;img src=x onerror=&#39;1&#39;&#62;&#38;");
});

test("every text has a Chinese version that keeps its value", () => {
  const used = [...source.matchAll(/\bt\("([^"]+)"/g)].map(([, text]) => text).concat(Object.values(EARLY));
  assert.deepEqual([...new Set(used)].sort(), Object.keys(CHINESE).sort());
  for (const [english, chinese] of Object.entries(CHINESE)) assert.equal(chinese.includes("{0}"), english.includes("{0}"), english);
});

test("the language is the one of Acode", () => {
  for (const [language, text] of [["zh-cn", "提问"], ["zh-CN", "提问"], ["zh-tw", "Ask"], ["en-us", "Ask"], [undefined, "Ask"]]) {
    useLanguage(language);
    assert.equal(t("Ask"), text);
  }
});
