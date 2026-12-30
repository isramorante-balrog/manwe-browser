<p align="center"><img src="build/icon.png" width="96" alt=""></p>
<h1 align="center">Manwë</h1>
<p align="center">A browser without ads, with the engine of Chrome, that Claude can drive with your API key. Free and open source.<br><a href="README.md">Español</a> · <a href="https://github.com/isramorante-balrog/manwe-browser/releases/latest">Download</a> · <a href="docs/RUNBOOK.md">Runbook (Spanish)</a> · <a href="SECURITY.md">Security</a></p>

![Claude compares flights and asks before choosing one](docs/img/claude.png)

## What it does

| | |
|---|---|
| **Browse** | Chromium with Google as its search engine. Normal and private tabs, bookmarks you can bring from Chrome, history, downloads, permissions per site, PDF and printing |
| **No ads** | Blocks ads and trackers with the EasyList, EasyPrivacy and uBlock Origin lists. If a site breaks, pause it there only |
| **Claude** | Reads pages, opens tabs, fills in forms, clicks and uploads files. You see its plan and each step, and can pause or stop it |
| **Permission** | It asks before acting, or acts alone when there are no consequences. Buying, sending, publishing or deleting is always asked |
| **Spending** | Limits per month, task, steps and call. A request goes out only if it fits in what is left |
| **Projects** | Instructions, notes, documents and a folder where Claude reads and writes |
| **Calls** | One button transcribes the call on your computer, and Claude suggests answers, solutions and code while you talk |
| **Copy and paste** | Text, code, pictures and files. *Insert* types into the field of the page where the cursor is |
| **Agents** | Each with its instructions, project, model and spending limit. Chat with them or give them scheduled tasks |
| **Shortcuts** | Texts you use often, with `/` |

## Connect Claude

Open the Claude panel, press **Create a key** and paste it. It is paid by use on your Anthropic account, apart from the claude.ai subscription. The limits start at US$20 per month and US$1 per task.

The default model is Claude Opus 5.6, which Anthropic only offers to accounts with 30-day data retention. In *Settings* you can change to Sonnet, at half the price, or Haiku. Call suggestions use Haiku.

## Your claude.ai projects

The Claude API gives no access to the projects of your claude.ai account. They come with the file that claude.ai gives you in *Settings, Privacy, Export data*. Bringing it again updates the documents and keeps what you added in Manwë. Changes made here do not go back to claude.ai.

## Agents and scheduled tasks

An agent is Claude with a steady job. When it acts alone, delicate things still wait for your permission. Tasks need Manwë to be open: if it was closed or the computer was off at the time, the task runs only once when you open it. On Windows and macOS, *Settings* can open Manwë when the computer starts.

## Calls

Open the call in a tab and press **Call** or `Ctrl+Shift+L`. The first time it downloads the speech recognition (154 MB), which works inside your computer in Spanish, English, German and French. Claude gets the text and, if you allow it, a picture of the call, never the sound.

**Tell the others that you use an assistant that transcribes.** In many places the law requires it.

On Windows it can also listen to calls of other applications. On macOS and Linux use the web version of the call.

## What it does not do yet

- **Chrome extensions, a password manager and protected video** such as Netflix or Disney+.
- **Google may refuse sign-in** with its insecure browser notice. Manwë identifies itself by its name and does not try to get around that control.
- **No blocker stops 100% of ads.** YouTube and other sites change theirs often, and the lists take time to catch up.
- Cowork connectors (MCP).

## What has been tested

The automatic tests drive the real browser: 14 for browsing, 18 for Claude and 6 for calls with the real speech model. Claude is tested with a simulated service, and the call with a recording. It has not been tried yet with a real API account, or with Meet, Teams and Zoom.

## Development

`npm ci` and `npm start`, with Node 24. See [CONTRIBUTING.md](CONTRIBUTING.md). [MIT](LICENSE) license. This project is independent of Anthropic and Google. Manwë is a name created by J. R. R. Tolkien.
