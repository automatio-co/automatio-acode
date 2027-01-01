# Automatio for Acode

Ask an AI agent to look something up, explain a piece of code or write a text while you go on coding. The answer comes back into a panel in Acode's sidebar.

- **Ask**: type a question or a task. The agent of [Automatio](https://automatio.ai) searches the web, reads pages and runs code on its own machine, then answers. You can close Acode meanwhile; the answer is there when you open it again.
- **Ask about selected text**: select code or text, then tap the Automatio icon in the selection menu. The selection goes with your question.
- **Search the web**: titles, addresses and descriptions, in the same panel.
- **Read a web page into a new file**: run "Automatio: read a web page into a new file" from the command palette.
- Put an answer at the cursor, into a new file or on the clipboard.

## Start

1. Open the Automatio panel in the sidebar.
2. Tap "Get an API key". On automatio.ai, make a key with "Agent runs" on and the tools `web_search` and `web_read_url` allowed.
3. Paste the key and tap "Save key".

You need an Automatio account. It is free to start, with 1,000 credits and no card; paid plans start at $18 a month. Tasks, searches and page reads spend credits.

## What leaves your device

Only what you send: your question, the selected text or the open file when you add it, a search query or a page address. It goes to automatio.ai over HTTPS. The plugin does not change your files by itself, and it does not collect anything else. The API key is kept in Acode's encrypted plugin storage.

Privacy: https://automatio.ai/privacy

## 中文

Acode 的语言设为简体中文时，插件也显示中文。

- **提问**：在侧边栏的 Automatio 面板中输入问题或任务。智能体会搜索网页、阅读页面并给出答案。期间可以关闭 Acode，再次打开时即可看到答案。
- **就选中的文字提问**：选中代码或文字，点击选择菜单中的 Automatio 图标。
- **搜索网页**，或用命令面板**读取网页到新文件**。

先在面板中点击“获取 API 密钥”，在 automatio.ai 创建密钥，打开 Agent runs，并允许 `web_search` 和 `web_read_url`，再粘贴保存。注册免费，赠送 1,000 积分，无需银行卡；付费套餐每月 18 美元起。只有你发送的问题、选中的文字、打开的文件、搜索词或网址会发送到 automatio.ai。

欢迎在 issue 中指正译文。

## Help

support@automatio.ai or https://github.com/automatio-co/automatio-acode/issues

MIT licence.
