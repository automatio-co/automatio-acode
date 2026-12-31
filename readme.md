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

## Help

support@automatio.ai or https://github.com/automatio-co/automatio-acode/issues

MIT licence.
