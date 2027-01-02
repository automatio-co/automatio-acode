(() => {
  const ID = "ai.automatio";
  const API = "https://automatio.ai/api/v1/";
  const KEYS_PAGE = "https://automatio.ai/integrations?tab=api-keys";
  const SECRET = "api_key";
  const JOB = `${ID}.task`;
  const MAX_GOAL = 25000;
  const POLL_MS = 4000;
  // An agent can begin with a remark about its work. Only what stands below the marker line goes into the file.
  const MARKER_RULE = "Write a line that holds only === TEXT === directly before the text or code that is asked for. A remark about your work stands above that line.";
  const MARKER = /^[ \t*`]*={3,}[ \t]*TEXT[ \t]*={3,}[ \t*`]*$/im;
  const EARLY = {
    credit_limit: "The task reached its credit limit, so the answer may be incomplete.",
    account_credits: "The account ran out of credits, so the answer may be incomplete.",
    step_limit: "The task reached its step limit, so the answer may be incomplete.",
    access_ended: "The API key lost its access, so the answer may be incomplete.",
    answer_cut_off: "The answer was cut off because it was too long.",
  };

  // The texts in Simplified Chinese. The English text is the key, so one without a translation stays readable.
  const CHINESE = {
    "The task reached its credit limit, so the answer may be incomplete.": "任务达到积分上限，答案可能不完整。",
    "The account ran out of credits, so the answer may be incomplete.": "账号积分已用完，答案可能不完整。",
    "The task reached its step limit, so the answer may be incomplete.": "任务达到步数上限，答案可能不完整。",
    "The API key lost its access, so the answer may be incomplete.": "API 密钥已失去权限，答案可能不完整。",
    "The answer was cut off because it was too long.": "答案太长，已被截断。",
    "Automatio does not accept this API key. Set a new one.": "Automatio 不接受此 API 密钥，请设置新的密钥。",
    "Automatio answered with error {0}.": "Automatio 返回错误 {0}。",
    "The agent asks a question or needs an approval. Open the task on automatio.ai to answer it.": "智能体提出了问题或需要你的许可。请在 automatio.ai 上打开任务来回答。",
    "The task failed.": "任务失败。",
    "The task was stopped.": "任务已停止。",
    "The task ended early, so the answer may be incomplete.": "任务提前结束，答案可能不完整。",
    "The answer uses your Google data, so it is shown only on automatio.ai.": "答案使用了你的 Google 数据，因此只在 automatio.ai 上显示。",
    "The task ended without an answer.": "任务已结束，但没有答案。",
    "Nothing found.": "没有找到结果。",
    "Automatio: ask about the selected text": "Automatio：就选中的文字提问",
    "Automatio: read a web page into a new file": "Automatio：读取网页到新文件",
    "Ask Automatio": "向 Automatio 提问",
    "Automatio could not be reached. Check your internet connection.": "无法连接 Automatio，请检查网络。",
    "API key": "API 密钥",
    "Automatio API key": "Automatio API 密钥",
    "Save key": "保存密钥",
    "Ask an AI agent to research or write something while you code. It works in your Automatio account and spends its credits. A free account is enough to start.": "写代码的同时，让 AI 智能体帮你查资料或写内容。它在你的 Automatio 账号中工作，并消耗账号的积分。免费账号即可开始使用。",
    "Get an API key": "获取 API 密钥",
    "The key is stored encrypted on this device.": "密钥加密保存在本设备上。",
    "Acode's secret storage is not available, so the key is kept only until you close Acode.": "Acode 的加密存储不可用，密钥只保留到你关闭 Acode 为止。",
    "What should the agent find out or do?": "想让智能体查什么或做什么？",
    "Question for Automatio": "给 Automatio 的问题",
    "Send the open file too": "同时发送当前打开的文件",
    "Ask": "提问",
    "Search the web": "搜索网页",
    "Stop": "停止",
    "Insert": "插入",
    "New file": "新建文件",
    "Copy": "复制",
    "Remove API key": "移除 API 密钥",
    "Copied": "已复制",
    "The agent is working.": "智能体正在工作。",
    "With {0} selected characters. ": "附带选中的 {0} 个字符。 ",
    "Remove": "移除",
    "Select some text first": "请先选中一些文字",
    "Added to your question in the Automatio panel": "已添加到 Automatio 面板的问题中",
    "Set your API key in the Automatio panel first": "请先在 Automatio 面板中设置 API 密钥",
    "Sending your question.": "正在发送问题。",
    "The agent is working. You can go on coding.": "智能体正在工作，你可以继续写代码。",
    "Automatio: the task has ended": "Automatio：任务已结束",
    "Stopping.": "正在停止。",
    "Searching.": "正在搜索。",
    "Address of the page": "网页地址",
    "Reading the page": "正在读取网页",
    "Open a file first": "请先打开一个文件",
    "Inserted at the cursor": "已插入到光标处",
  };
  let isChinese = false;

  /** Acode names the language `zh-cn`, or the way the phone does until the person picks one. */
  function useLanguage(language) {
    isChinese = /^zh-(cn|hans)/i.test(language || "");
  }

  /** The text in the language of Acode, with `{0}` replaced by `value`. */
  function t(text, value = "") {
    return ((isChinese && CHINESE[text]) || text).replace("{0}", () => value);
  }

  /** The API's own reason and, where it names one, what fixes it. */
  function errorText(status, body) {
    if (status === 401) return t("Automatio does not accept this API key. Set a new one.");
    const error = typeof body?.error === "object" ? body.error?.message : body?.error;
    const parts = [error, body?.remedy?.action].filter(Boolean);
    return [...new Set(parts)].join(" ") || t("Automatio answered with error {0}.", status);
  }

  function splitAnswer(result) {
    const line = MARKER.exec(result);
    if (!line) return { remark: "", answer: result };
    const before = result.slice(0, line.index).trim();
    const after = result.slice(line.index + line[0].length).trim();
    return after ? { remark: before, answer: after } : { remark: "", answer: before };
  }

  /** What the person reads for a task, whatever its state. */
  function taskText(task) {
    const notes = [];
    if (task.status === "awaiting_input") {
      notes.push(t("The agent asks a question or needs an approval. Open the task on automatio.ai to answer it."));
    }
    if (task.status === "failed") notes.push(t("The task failed."));
    if (task.status === "cancelled") notes.push(t("The task was stopped."));
    if (task.stoppedEarly) notes.push(t(EARLY[task.stoppedEarly] || "") || t("The task ended early, so the answer may be incomplete."));
    if (task.resultWithheld) notes.push(t("The answer uses your Google data, so it is shown only on automatio.ai."));
    const { remark, answer } = splitAnswer(task.result || "");
    if (remark) notes.push(remark);
    if (!answer && !notes.length) notes.push(t("The task ended without an answer."));
    return { answer, note: notes.join(" ") };
  }

  function searchText(data) {
    const rows = (data?.results || []).filter((row) => row?.url);
    if (!rows.length) return t("Nothing found.");
    return rows.map((row) => [row.title || row.url, row.url, row.description].filter(Boolean).join("\n")).join("\n\n");
  }

  /** The question, with the selected text or the open file behind it when the person asked for that. */
  function buildGoal(question, context) {
    const head = `${question.trim()}\n\n${MARKER_RULE}`;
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
      useLanguage(acode.require("settings")?.value?.lang);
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
      commands.addCommand({ name: `${ID}.ask`, description: t("Automatio: ask about the selected text"), exec: () => this.askSelection() });
      commands.addCommand({ name: `${ID}.read`, description: t("Automatio: read a web page into a new file"), exec: () => this.readPage() });
      this.menuIcon = document.createElement("span");
      this.menuIcon.className = "icon automatio-sidebar";
      acode.require("selectionMenu").add(() => this.askSelection(), this.menuIcon, "selected", true, { id: ID, label: t("Ask Automatio") });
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
        throw new Error(t("Automatio could not be reached. Check your internet connection."));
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
      const input = el("input", { type: "password", placeholder: t("API key"), autocomplete: "off", "aria-label": t("Automatio API key") });
      const error = el("p", { className: "automatio-error", textContent: message });
      const save = el("button", { textContent: t("Save key") });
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
        el("p", { textContent: t("Ask an AI agent to research or write something while you code. It works in your Automatio account and spends its credits. A free account is enough to start.") }),
        link(t("Get an API key"), KEYS_PAGE),
        input,
        save,
        error,
        el("p", {
          className: "automatio-small",
          textContent: this.ctx ? t("The key is stored encrypted on this device.") : t("Acode's secret storage is not available, so the key is kept only until you close Acode."),
        })
      );
    }

    renderMain() {
      this.question = el("textarea", { rows: 5, placeholder: t("What should the agent find out or do?"), "aria-label": t("Question for Automatio") });
      this.contextLine = el("div", { className: "automatio-context" });
      this.fileBox = el("input", { type: "checkbox" });
      const fileLabel = el("label", {}, this.fileBox, ` ${t("Send the open file too")}`);
      this.askButton = el("button", { textContent: t("Ask") });
      this.searchButton = el("button", { className: "automatio-second", textContent: t("Search the web") });
      this.stopButton = el("button", { className: "automatio-second", textContent: t("Stop"), hidden: true });
      this.status = el("p", { className: "automatio-status", role: "status" });
      this.answer = el("div", { className: "automatio-answer", hidden: true });
      const insert = el("button", { className: "automatio-second", textContent: t("Insert") });
      const file = el("button", { className: "automatio-second", textContent: t("New file") });
      const copy = el("button", { className: "automatio-second", textContent: t("Copy") });
      this.actions = el("div", { className: "automatio-row", hidden: true }, insert, file, copy);
      const forget = el("button", { className: "automatio-link", textContent: t("Remove API key") });

      this.askButton.onclick = () => this.ask();
      this.searchButton.onclick = () => this.search();
      this.stopButton.onclick = () => this.stop();
      insert.onclick = () => this.insert();
      file.onclick = () => acode.newEditorFile("automatio.md", { text: this.answer.textContent, render: true });
      copy.onclick = () => {
        cordova.plugins.clipboard.copy(this.answer.textContent);
        toast(t("Copied"));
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
        this.busy(true, t("The agent is working."));
        this.poll(this.job);
      }
    }

    showContext() {
      if (!this.contextLine) return;
      if (!this.context) return this.contextLine.replaceChildren();
      const drop = el("button", { className: "automatio-link", textContent: t("Remove") });
      drop.onclick = () => {
        this.context = null;
        this.showContext();
      };
      this.contextLine.replaceChildren(el("span", { textContent: t("With {0} selected characters. ", this.context.text.length) }), drop);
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
      if (!text.trim()) return toast(t("Select some text first"));
      const name = editorManager.activeFile?.filename || "the open file";
      this.context = { label: `Selected text from ${name}`, text };
      this.showContext();
      toast(this.key ? t("Added to your question in the Automatio panel") : t("Set your API key in the Automatio panel first"));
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
      this.busy(true, t("Sending your question."));
      try {
        const task = await this.call("POST", "agent", { goal: buildGoal(question, context), idempotencyKey: newKey() });
        this.job = task.jobId;
        localStorage.setItem(JOB, task.jobId);
        this.context = null;
        this.showContext();
        this.busy(true, t("The agent is working. You can go on coding."));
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
      toast(t("Automatio: the task has ended"));
    }

    async stop() {
      const job = this.job;
      if (!job) return;
      this.stopButton.disabled = true;
      this.status.textContent = t("Stopping.");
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
      this.busy(true, t("Searching."));
      try {
        const data = await this.tool("web_search", { query });
        this.busy(false);
        this.show(searchText(data));
      } catch (error) {
        this.fail(error);
      }
    }

    async readPage() {
      if (!this.key) return toast(t("Set your API key in the Automatio panel first"));
      const url = await acode.require("prompt")(t("Address of the page"), "https://", "url", { required: true, match: /^https?:\/\/[^\s]+\.[^\s]+$/i, capitalize: false });
      if (!url) return;
      toast(t("Reading the page"));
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
      if (!editor?.insert || (editorManager.activeFile?.type || "editor") !== "editor") return toast(t("Open a file first"));
      editor.insert(this.answer.textContent);
      toast(t("Inserted at the cursor"));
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
  if (typeof module !== "undefined") module.exports = { errorText, taskText, searchText, buildGoal, escapeHtml, MAX_GOAL, MARKER_RULE, CHINESE, EARLY, t, useLanguage };
})();
