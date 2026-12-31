(() => {
  const ID = "ai.automatio";
  const API = "https://automatio.ai/api/v1/";
  const KEYS_PAGE = "https://automatio.ai/integrations?tab=api-keys";
  const SECRET = "api_key";
  const JOB = `${ID}.task`;
  const MAX_GOAL = 25000;
  const POLL_MS = 4000;
  const EARLY = {
    credit_limit: "The task reached its credit limit, so the answer may be incomplete.",
    account_credits: "The account ran out of credits, so the answer may be incomplete.",
    step_limit: "The task reached its step limit, so the answer may be incomplete.",
    access_ended: "The API key lost its access, so the answer may be incomplete.",
    answer_cut_off: "The answer was cut off because it was too long.",
  };

  /** The API's own reason and, where it names one, what fixes it. */
  function errorText(status, body) {
    if (status === 401) return "Automatio does not accept this API key. Set a new one.";
    const error = typeof body?.error === "object" ? body.error?.message : body?.error;
    const parts = [error, body?.remedy?.action].filter(Boolean);
    return [...new Set(parts)].join(" ") || `Automatio answered with error ${status}.`;
  }

  /** What the person reads for a task, whatever its state. */
  function taskText(task) {
    const notes = [];
    if (task.status === "awaiting_input") {
      notes.push("The agent asks a question or needs an approval. Open the task on automatio.ai to answer it.");
    }
    if (task.status === "failed") notes.push("The task failed.");
    if (task.status === "cancelled") notes.push("The task was stopped.");
    if (task.stoppedEarly) notes.push(EARLY[task.stoppedEarly] || "The task ended early, so the answer may be incomplete.");
    if (task.resultWithheld) notes.push("The answer uses your Google data, so it is shown only on automatio.ai.");
    const answer = task.result || "";
    if (!answer && !notes.length) notes.push("The task ended without an answer.");
    return { answer, note: notes.join(" ") };
  }

  function searchText(data) {
    const rows = (data?.results || []).filter((row) => row?.url);
    if (!rows.length) return "Nothing found.";
    return rows.map((row) => [row.title || row.url, row.url, row.description].filter(Boolean).join("\n")).join("\n\n");
  }

  /** The question, with the selected text or the open file behind it when the person asked for that. */
  function buildGoal(question, context) {
    const head = question.trim();
    if (!context?.text) return head.slice(0, MAX_GOAL);
    const intro = `\n\n${context.label}:\n`;
    const room = MAX_GOAL - head.length - intro.length;
    if (room <= 0) return head.slice(0, MAX_GOAL);
    return head + intro + context.text.slice(0, room);
  }

  function newKey() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  class Automatio {
    async init(baseUrl, ctx) {
      this.ctx = ctx;
      this.key = ctx ? await ctx.getSecret(SECRET, "") : "";
      this.alive = true;
      this.context = null;

      acode.addIcon("automatio-sidebar", `${baseUrl}sidebar.png`);
      this.style = document.createElement("style");
      this.style.textContent = CSS;
      document.head.append(this.style);

      acode.require("sidebarApps").add("automatio-sidebar", ID, "Automatio", (container) => this.render(container), false, () => {});

      const commands = acode.require("commands");
      commands.addCommand({ name: `${ID}.ask`, description: "Automatio: ask about the selected text", exec: () => this.askSelection() });
      commands.addCommand({ name: `${ID}.read`, description: "Automatio: read a web page into a new file", exec: () => this.readPage() });
      this.menuIcon = document.createElement("span");
      this.menuIcon.className = "icon automatio-sidebar";
      acode.require("selectionMenu").add(() => this.askSelection(), this.menuIcon, "selected", true, { id: ID, label: "Ask Automatio" });
    }

    destroy() {
      this.alive = false;
      clearTimeout(this.timer);
      const commands = acode.require("commands");
      commands.removeCommand(`${ID}.ask`);
      commands.removeCommand(`${ID}.read`);
      acode.require("sidebarApps").remove(ID);
      // Acode's selection menu has no way to take an entry out again: askSelection() does nothing from here on.
      this.menuIcon.remove();
      this.style.remove();
    }

    // ---- API

    async call(method, path, body) {
      let response;
      try {
        response = await fetch(API + path, {
          method,
          headers: { Authorization: `Bearer ${this.key}`, ...(body ? { "Content-Type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch {
        throw new Error("Automatio could not be reached. Check your internet connection.");
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const error = new Error(errorText(response.status, data));
        error.status = response.status;
        throw error;
      }
      return data;
    }

    async tool(name, body) {
      const answer = await this.call("POST", `tools/${name}`, body);
      if (!answer?.success) throw new Error(errorText(200, answer).replace(" 200", ""));
      return answer.data;
    }

    // ---- screen

    render(container) {
      this.container = container;
      container.classList.add("automatio-panel", "scroll");
      if (this.key) this.renderMain();
      else this.renderKey();
    }

    renderKey(message = "") {
      const input = el("input", { type: "password", placeholder: "API key", autocomplete: "off", "aria-label": "Automatio API key" });
      const error = el("p", { className: "automatio-error", textContent: message });
      const save = el("button", { textContent: "Save key" });
      save.onclick = async () => {
        const key = input.value.trim();
        if (!key) return;
        save.disabled = true;
        error.textContent = "";
        const before = this.key;
        this.key = key;
        try {
          await this.call("GET", "me");
          if (this.ctx) await this.ctx.setSecret(SECRET, key);
          this.renderMain();
        } catch (e) {
          this.key = before;
          error.textContent = e.message;
          save.disabled = false;
        }
      };
      this.container.replaceChildren(
        el("h3", { textContent: "Automatio" }),
        el("p", { textContent: "Ask an AI agent to research or write something while you code. It works in your Automatio account and spends its credits. A free account is enough to start." }),
        link("Get an API key", KEYS_PAGE),
        input,
        save,
        error,
        el("p", {
          className: "automatio-small",
          textContent: this.ctx ? "The key is stored encrypted on this device." : "Acode's secret storage is not available, so the key is kept only until you close Acode.",
        })
      );
    }

    renderMain() {
      this.question = el("textarea", { rows: 5, placeholder: "What should the agent find out or do?", "aria-label": "Question for Automatio" });
      this.contextLine = el("div", { className: "automatio-context" });
      this.fileBox = el("input", { type: "checkbox" });
      const fileLabel = el("label", {}, this.fileBox, " Send the open file too");
      this.askButton = el("button", { textContent: "Ask" });
      this.searchButton = el("button", { className: "automatio-second", textContent: "Search the web" });
      this.stopButton = el("button", { className: "automatio-second", textContent: "Stop", hidden: true });
      this.status = el("p", { className: "automatio-status", role: "status" });
      this.answer = el("div", { className: "automatio-answer", hidden: true });
      const insert = el("button", { className: "automatio-second", textContent: "Insert" });
      const file = el("button", { className: "automatio-second", textContent: "New file" });
      const copy = el("button", { className: "automatio-second", textContent: "Copy" });
      this.actions = el("div", { className: "automatio-row", hidden: true }, insert, file, copy);
      const forget = el("button", { className: "automatio-link", textContent: "Remove API key" });

      this.askButton.onclick = () => this.ask();
      this.searchButton.onclick = () => this.search();
      this.stopButton.onclick = () => this.stop();
      insert.onclick = () => this.insert();
      file.onclick = () => acode.newEditorFile("automatio.md", { text: this.answer.textContent, render: true });
      copy.onclick = () => {
        cordova.plugins.clipboard.copy(this.answer.textContent);
        toast("Copied");
      };
      forget.onclick = async () => {
        clearTimeout(this.timer);
        localStorage.removeItem(JOB);
        this.key = "";
        if (this.ctx) await this.ctx.deleteSecret(SECRET);
        this.renderKey();
      };

      this.container.replaceChildren(
        el("h3", { textContent: "Automatio" }),
        this.question,
        this.contextLine,
        fileLabel,
        el("div", { className: "automatio-row" }, this.askButton, this.searchButton, this.stopButton),
        this.status,
        this.answer,
        this.actions,
        forget
      );
      this.showContext();
      // A task goes on when Acode is closed, so its answer is picked up again here.
      this.job = localStorage.getItem(JOB);
      if (this.job) {
        this.busy(true, "The agent is working.");
        this.poll(this.job);
      }
    }

    showContext() {
      if (!this.contextLine) return;
      if (!this.context) return this.contextLine.replaceChildren();
      const drop = el("button", { className: "automatio-link", textContent: "Remove" });
      drop.onclick = () => {
        this.context = null;
        this.showContext();
      };
      this.contextLine.replaceChildren(el("span", { textContent: `With ${this.context.text.length} selected characters. ` }), drop);
    }

    busy(on, text = "") {
      this.askButton.disabled = on;
      this.searchButton.disabled = on;
      this.stopButton.hidden = !(on && this.job);
      this.stopButton.disabled = false;
      this.status.textContent = text;
      this.status.classList.remove("automatio-error");
      if (on) this.show("");
    }

    fail(error) {
      this.busy(false, error.message);
      this.status.classList.add("automatio-error");
      if (error.status === 401) {
        this.key = "";
        this.renderKey(error.message);
      }
    }

    /** Answers are other people's words as well as the model's, so they are only ever set as text. */
    show(text) {
      this.answer.textContent = text;
      this.answer.hidden = !text;
      this.actions.hidden = !text;
    }

    // ---- actions

    askSelection() {
      if (!this.alive) return;
      const text = editorManager.editor?.getCopyText?.() || "";
      if (!text.trim()) return toast("Select some text first");
      const name = editorManager.activeFile?.filename || "the open file";
      this.context = { label: `Selected text from ${name}`, text };
      this.showContext();
      toast(this.key ? "Added to your question in the Automatio panel" : "Set your API key in the Automatio panel first");
      this.question?.focus();
    }

    fileContext() {
      const open = editorManager.activeFile;
      const text = open?.type === undefined || open?.type === "editor" ? editorManager.editor?.getValue?.() : "";
      return text ? { label: `The file ${open?.filename || "in the editor"}`, text } : null;
    }

    async ask() {
      const question = this.question.value.trim();
      if (!question) return this.question.focus();
      const context = this.fileBox.checked ? this.fileContext() || this.context : this.context;
      this.job = null;
      this.busy(true, "Sending your question.");
      try {
        const task = await this.call("POST", "agent", { goal: buildGoal(question, context), idempotencyKey: newKey() });
        this.job = task.jobId;
        localStorage.setItem(JOB, task.jobId);
        this.context = null;
        this.showContext();
        this.busy(true, "The agent is working. You can go on coding.");
        this.poll(task.jobId);
      } catch (error) {
        this.fail(error);
      }
    }

    poll(job, misses = 0) {
      clearTimeout(this.timer);
      this.timer = setTimeout(async () => {
        if (!this.alive || this.job !== job) return;
        let task;
        try {
          task = await this.call("GET", `agent/${encodeURIComponent(job)}`);
        } catch (error) {
          if (!this.alive || this.job !== job) return;
          // A phone loses its connection now and then: only a definite refusal, or a long silence, ends the wait.
          const refused = error.status && error.status < 500 && error.status !== 429;
          if (refused || misses >= 20) {
            if (refused) this.finish();
            return this.fail(error);
          }
          return this.poll(job, misses + 1);
        }
        if (!this.alive || this.job !== job) return;
        if (task.status === "running") return this.poll(job);
        this.done(task);
      }, POLL_MS);
    }

    finish() {
      this.job = null;
      localStorage.removeItem(JOB);
    }

    done(task) {
      this.finish();
      const { answer, note } = taskText(task);
      this.busy(false, note);
      this.show(answer);
      toast("Automatio: the task has ended");
    }

    async stop() {
      const job = this.job;
      if (!job) return;
      this.stopButton.disabled = true;
      this.status.textContent = "Stopping.";
      try {
        const task = await this.call("POST", `agent/${encodeURIComponent(job)}/cancel`);
        if (this.job !== job) return;
        clearTimeout(this.timer);
        this.done(task);
      } catch (error) {
        this.stopButton.disabled = false;
        this.status.textContent = error.message;
      }
    }

    async search() {
      const query = this.question.value.trim();
      if (!query) return this.question.focus();
      this.job = null;
      this.busy(true, "Searching.");
      try {
        const data = await this.tool("web_search", { query });
        this.busy(false);
        this.show(searchText(data));
      } catch (error) {
        this.fail(error);
      }
    }

    async readPage() {
      if (!this.key) return toast("Set your API key in the Automatio panel first");
      const url = await acode.require("prompt")("Address of the page", "https://", "url", { required: true, match: /^https?:\/\/[^\s]+\.[^\s]+$/i, capitalize: false });
      if (!url) return;
      toast("Reading the page");
      try {
        const page = await this.tool("web_read_url", { url });
        const title = page.title || url;
        acode.newEditorFile("page.md", { text: `# ${title}\n\n${page.url || url}\n\n${page.content || ""}\n`, render: true });
      } catch (error) {
        acode.alert("Automatio", escapeHtml(error.message));
      }
    }

    insert() {
      const editor = editorManager.editor;
      if (!editor?.insert || (editorManager.activeFile?.type || "editor") !== "editor") return toast("Open a file first");
      editor.insert(this.answer.textContent);
      toast("Inserted at the cursor");
    }
  }

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
      if (name in node && name !== "role") node[name] = value;
      else node.setAttribute(name, value);
    }
    node.append(...children);
    return node;
  }

  function link(text, href) {
    const node = el("button", { className: "automatio-link", textContent: text });
    node.onclick = () => (window.system?.openInBrowser ? system.openInBrowser(href) : window.open(href));
    return node;
  }

  function toast(text) {
    window.toast?.(text, 3000);
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  }

  const CSS = `
.automatio-panel { padding: 10px; box-sizing: border-box; overflow-y: auto; max-height: 100%; color: var(--primary-text-color); font-size: 14px; }
.automatio-panel h3 { margin: 0 0 8px; font-size: 16px; }
.automatio-panel p { margin: 8px 0; line-height: 1.4; }
.automatio-panel textarea, .automatio-panel input[type=password] { display: block; width: 100%; box-sizing: border-box; margin: 6px 0; padding: 8px; border: 1px solid var(--border-color); border-radius: 6px; background: var(--secondary-color); color: var(--secondary-text-color); font: inherit; resize: vertical; }
.automatio-panel textarea, .automatio-panel input[type=password] { width: 100% !important; max-width: none !important; min-width: 0; margin: 6px 0 !important; } /* Acode sizes every input in its sidebar by an id rule. */
.automatio-panel textarea { height: 7.5em; min-height: 7.5em; line-height: 1.4; }
.automatio-panel input[type=checkbox] { flex: none; width: 18px !important; min-width: 18px !important; height: 18px !important; margin: 0 !important; }
.automatio-panel label { display: flex; align-items: center; gap: 6px; margin: 6px 0; }
.automatio-panel button { min-height: 36px; padding: 6px 12px; border: 0; border-radius: 6px; background: var(--button-background-color); color: var(--button-text-color); font: inherit; }
.automatio-panel button:disabled { opacity: .5; }
.automatio-panel button.automatio-second { background: var(--secondary-color); color: var(--secondary-text-color); border: 1px solid var(--border-color); }
.automatio-panel button.automatio-link { padding: 0; background: none; color: inherit; text-decoration: underline; }
.automatio-panel [hidden] { display: none !important; }
.automatio-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.automatio-answer { margin: 8px 0; padding: 8px; border: 1px solid var(--border-color); border-radius: 6px; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; line-height: 1.45; }
.automatio-error { color: var(--error-text-color); }
.automatio-small { font-size: 12px; opacity: .8; }
`;

  if (typeof window !== "undefined" && window.acode) {
    const app = new Automatio();
    acode.setPluginInit(ID, async (baseUrl, _page, options) => {
      await app.init(baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`, options?.ctx || null);
    });
    acode.setPluginUnmount(ID, () => app.destroy());
  }
  if (typeof module !== "undefined") module.exports = { errorText, taskText, searchText, buildGoal, escapeHtml, MAX_GOAL };
})();
