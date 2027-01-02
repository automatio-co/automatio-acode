// The plugin in the real app on an Android emulator: installed through Acode's own screens, then used.
// Answers of Automatio are made up here, except the first one, which is the real service refusing a wrong key.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";

const APP = "com.foxdebug.acode";
const PORT = 8123;
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8", maxBuffer: 5e7, timeout: 60000 });
process.on("uncaughtException", (error) => {
  console.error(error);
  shot("failed");
  process.exit(1);
});
const step = (text) => console.log(`${Math.round(process.uptime())}s ${text}`);
setTimeout(() => {
  shot("too-long");
  console.error("the whole test took too long");
  process.exit(1);
}, 13 * 60000).unref();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
fs.mkdirSync("shots", { recursive: true });

const server = http.createServer((_request, response) => response.end(fs.readFileSync("plugin.zip")));
await new Promise((done) => server.listen(PORT, "0.0.0.0", done));

async function until(what, check, ms = 60000) {
  step(`waiting for ${what}`);
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(500);
  }
  shot("failed");
  throw new Error(`timed out: ${what}${last ? ` (${last.message})` : ""}`);
}

function shot(name) {
  fs.writeFileSync(`shots/${name}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 5e7, timeout: 60000 }));
}

let socket;
let count = 0;
const waiting = new Map();
const requests = [];
let real = true;
let polls = 0;

async function connect() {
  // The web view swaps its renderer while the app starts, and a connection made too early is never answered.
  for (let attempt = 1; ; attempt++) {
    try {
      return await attach();
    } catch (error) {
      step(`attempt ${attempt}: ${error.message}`);
      shot(`connect-${attempt}`);
      step(adb("shell", "dumpsys activity activities | grep -m1 -i resumedactivity").trim());
      socket?.close();
      if (attempt === 8) throw error;
      await sleep(3000);
    }
  }
}

async function attach() {
  const page = await until("the app's web view", async () => {
    const pid = adb("shell", "pidof", APP).trim().split(" ")[0];
    adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
    const pages = await (await fetch("http://127.0.0.1:9333/json", { signal: AbortSignal.timeout(5000) })).json();
    return pages.find((entry) => entry.type === "page" && entry.url.startsWith("https://localhost"));
  });
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, failed) => {
    socket.onopen = done;
    socket.onerror = () => failed(new Error("no connection to the web view"));
    setTimeout(() => failed(new Error("the web view does not open the connection")), 20000);
  });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    } else if (message.method === "Fetch.requestPaused") answer(message.params);
  };
  await send("Runtime.enable", {}, 10000);
  await send("Fetch.enable", { patterns: [{ urlPattern: "https://automatio.ai/*" }] }, 10000);
}

function send(method, params = {}, patience = 20000) {
  const id = ++count;
  return new Promise((done, failed) => {
    const timer = setTimeout(() => failed(new Error(`no answer to ${method} ${String(params.expression || "").slice(0, 120)}`)), patience);
    waiting.set(id, (message) => {
      clearTimeout(timer);
      done(message);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function run(expression) {
  const { result, error } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (error || result.exceptionDetails) throw new Error(error?.message || result.exceptionDetails.exception?.description || "script failed");
  return result.result.value;
}

const FAKE = {
  "GET /api/v1/me": () => ({ plan: "free" }),
  "POST /api/v1/agent": () => ({ jobId: "job-1", status: "running" }),
  "GET /api/v1/agent/job-1": () =>
    ++polls < 3
      ? { jobId: "job-1", status: "running" }
      : { jobId: "job-1", status: "completed", result: "Use Array.prototype.at(-1).\n<img src=x onerror=\"window.hacked=1\">" },
  "POST /api/v1/agent/job-1/cancel": () => ({ jobId: "job-1", status: "cancelled", result: "" }),
  "POST /api/v1/tools/web_search": () => ({
    success: true,
    data: { results: [{ title: "Array.prototype.at()", url: "https://docs.example/at", description: "Reads an item by index." }] },
  }),
  "POST /api/v1/tools/web_read_url": () => ({ success: true, data: { title: "Release notes", url: "https://docs.example/notes", content: "Version 2 is out." } }),
};

function answer({ requestId, request }) {
  const path = new URL(request.url).pathname;
  requests.push({ at: `${request.method} ${path}`, body: request.postData ? JSON.parse(request.postData) : null, auth: request.headers.Authorization });
  if (real) return send("Fetch.continueRequest", { requestId });
  const headers = [
    { name: "Access-Control-Allow-Origin", value: "*" },
    { name: "Access-Control-Allow-Headers", value: "Content-Type, Authorization" },
    { name: "Content-Type", value: "application/json" },
  ];
  if (request.method === "OPTIONS") return send("Fetch.fulfillRequest", { requestId, responseCode: 204, responseHeaders: headers });
  const make = FAKE[`${request.method} ${path}`];
  const body = Buffer.from(JSON.stringify(make ? make() : { error: "no such address" })).toString("base64");
  return send("Fetch.fulfillRequest", { requestId, responseCode: make ? 200 : 404, responseHeaders: headers, body });
}

const press = (selector, text) =>
  until(`${text || selector} to press`, () =>
    run(`(() => {
      const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find((n) => ${JSON.stringify(text || "")} === "" || n.textContent.trim() === ${JSON.stringify(text || "")});
      if (!node || node.disabled || !node.offsetParent) return false;
      node.click();
      return true;
    })()`)
  );
const type = (selector, text) =>
  run(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); n.value = ${JSON.stringify(text)}; n.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const panel = () => run(`document.querySelector(".automatio-panel")?.innerText || ""`);
const sees = (text) => until(`"${text}" in the panel`, async () => (await panel()).includes(text));
const openSidebar = async () => {
  if (!(await run(`!!document.querySelector("#sidebar.show")`))) await press(".icon.menu");
  await until("the sidebar", () => run(`!!document.querySelector("#sidebar.show")`));
};

adb("shell", "pm", "grant", APP, "android.permission.POST_NOTIFICATIONS");
adb("shell", "am", "start", "-n", `${APP}/.MainActivity`);
await sleep(15000);
await connect();
await until("Acode to load", () => run(`!!window.acode && !!window.editorManager?.editor && !!document.querySelector(".icon.menu")`), 180000);
await sleep(5000);
shot("1-acode");
// The first start asks about update checks.
await press(".prompt button", "Cancel");
await sleep(1000);

// Install through the Extensions panel, as a person does with a plugin's address.
await openSidebar();
await press('[data-action="sidebar-app"][data-id="extensions"]');
await press(".icon.add");
await press(".prompt.select li", "Remote");
await until("the address question", () => run(`!!document.querySelector("form.prompt input")`));
await type("form.prompt input", `http://10.0.2.2:${PORT}/plugin.zip`);
await run(`document.querySelector("form.prompt button[type=submit]").click()`);
await press('[data-action="sidebar-app"][data-id="ai.automatio"]');
await sees("Get an API key");
await sleep(1500);
shot("2-key");

// A wrong key, refused by the real service.
await type(".automatio-panel input[type=password]", "aut_wrong");
await press(".automatio-panel button", "Save key");
await sees("does not accept this API key");
real = false;

await type(".automatio-panel input[type=password]", "aut_made_up_for_this_test");
await press(".automatio-panel button", "Save key");
await until("the question box", () => run(`!!document.querySelector(".automatio-panel textarea")`));
assert.equal(requests.at(-1).auth, "Bearer aut_made_up_for_this_test");

// Selected code goes along with the question.
await run(`acode.newEditorFile("list.js", { text: "const last = list[list.length - 1];\\n", render: true })`);
await sleep(1500);
await run(`editorManager.editor.dispatch({ selection: { anchor: 0, head: editorManager.editor.state.doc.length } })`);
await run(`void acode.execCommand("ai.automatio.ask")`);
await openSidebar();
await sees("selected characters");
await type(".automatio-panel textarea", "Is there a shorter way to write this?");
const box = await run(`(() => { const p = document.querySelector(".automatio-panel"); const q = p.querySelector("textarea").getBoundingClientRect(); const c = p.querySelector("input[type=checkbox]").getBoundingClientRect(); return { high: q.height, wide: q.width / p.clientWidth, check: c.width }; })()`);
assert.ok(box.high > 90 && box.wide > 0.85 && box.check < 25, JSON.stringify(box));
shot("3-question");
await press(".automatio-panel button", "Ask");
await sees("The agent is working");
await sees("Array.prototype.at(-1)");
const asked = requests.find((entry) => entry.at === "POST /api/v1/agent");
assert.match(asked.body.goal, /^Is there a shorter way to write this\?\n\n.*=== TEXT ===.*\n\nSelected text from list\.js:\nconst last = list/);
assert.ok(asked.body.idempotencyKey);
assert.equal(await run(`document.querySelectorAll(".automatio-panel img").length + (window.hacked || 0)`), 0);
await sleep(3500);
shot("4-answer");

await press(".automatio-panel button", "New file");
await until("the answer in a file", () => run(`editorManager.activeFile.filename === "automatio.md" && editorManager.editor.getValue().includes("at(-1)")`));
await press(".automatio-panel button", "Insert");
await until("the answer twice", () => run(`editorManager.editor.getValue().split("at(-1)").length === 3`));

await openSidebar();
await type(".automatio-panel textarea", "array at method");
await press(".automatio-panel button", "Search the web");
await sees("https://docs.example/at");
shot("5-search");

// Stop, and a task that is picked up again after the app was closed.
polls = -1000;
await press(".automatio-panel button", "Ask");
await press(".automatio-panel button", "Stop");
await sees("The task was stopped.");
await press(".automatio-panel button", "Ask");
await sees("You can go on coding");
await until("the task on record", () => run(`localStorage.getItem("ai.automatio.task") === "job-1"`));
await sleep(3000);
// Without a network the plugin has to keep trying, and this test gets to put its stand-in for the service in place.
adb("shell", "svc", "wifi", "disable");
adb("shell", "svc", "data", "disable");
adb("shell", "am", "force-stop", APP);
adb("shell", "am", "start", "-n", `${APP}/.MainActivity`);
polls = 0;
await sleep(15000);
await connect();
await until("Acode again", () => run(`!!window.acode && !!window.editorManager?.editor`), 180000);
await openSidebar();
await press('[data-action="sidebar-app"][data-id="ai.automatio"]');
await sees("Array.prototype.at(-1)");
adb("shell", "svc", "wifi", "enable");
adb("shell", "svc", "data", "enable");

// Read a page into a file.
await run(`void acode.execCommand("ai.automatio.read")`);
await until("the address question", () => run(`!!document.querySelector("form.prompt input")`));
await type("form.prompt input", "https://docs.example/notes");
await run(`document.querySelector("form.prompt button[type=submit]").click()`);
await until("the page in a file", () => run(`editorManager.activeFile.filename === "page.md" && editorManager.editor.getValue().includes("Version 2 is out.")`));
await sleep(1000);
shot("6-page");

await openSidebar();
await press(".automatio-panel button", "Remove API key");
await sees("Get an API key");
// The same panel in Chinese, after Acode was set to it.
await run(`window.acode.require("settings").update({ lang: "zh-cn" }, false)`);
await sleep(2000);
adb("shell", "am", "force-stop", APP);
adb("shell", "am", "start", "-n", `${APP}/.MainActivity`);
await sleep(15000);
await connect();
await until("Acode in Chinese", () => run(`!!window.acode && !!window.editorManager?.editor && window.acode.require("settings").value.lang === "zh-cn"`), 180000);
await openSidebar();
await press('[data-action="sidebar-app"][data-id="ai.automatio"]');
await sees("获取 API 密钥");
shot("7-chinese-key");
await type(".automatio-panel input[type=password]", "aut_made_up_for_this_test");
await press(".automatio-panel button", "保存密钥");
await until("the question box in Chinese", () => run(`!!document.querySelector(".automatio-panel textarea")`));
await type(".automatio-panel textarea", "这段代码有没有更短的写法？");
polls = 0;
await press(".automatio-panel button", "提问");
await sees("智能体正在工作");
await sees("Array.prototype.at(-1)");
await sleep(3500);
shot("8-chinese-answer");

assert.ok(!requests.some((entry) => JSON.stringify(entry.body || "").includes("aut_")), "the key never goes into a request body");
console.log(`all steps passed, ${requests.length} requests`);
socket.close();
server.close();
