# Seguridad / Security

## Reportar un problema / Report a problem
Usa **Security, Report a vulnerability** en GitHub. No abras un issue público con detalles que permitan explotarlo.
Please use GitHub private vulnerability reporting instead of a public issue.

## Diseño / Design
- Web pages run in the Chromium sandbox with context isolation and no Node. They cannot open the pages of the browser or call its functions. The script that reads a page for Claude runs in a world the page cannot see.
- The API key is encrypted with the system keychain (DPAPI, Keychain, libsecret). On a Linux without a keyring it is stored without encryption, and Settings says so. It is only sent to `api.anthropic.com`.
- What leaves your computer for Claude: your messages, the context of the project, and the text and pictures of the tabs of the task. Claude sees only the tabs of its task unless you allow all, and never private ones unless the conversation began there. You can list sites it never touches.
- **Prompt injection is not a solved problem.** A page can try to give Claude orders. Claude is told to treat pages as information, actions ask for permission by default, and those with consequences are always asked. The browser recognises them by the words of the button, so it is a net and not a guarantee: watch it on pages you do not trust, and keep your bank in the forbidden list.
- Claude cannot type in password, one-time code or card fields, cannot run scripts in a page, asks before opening your private network, and reads and writes files only inside the folder of the project, links included.
- Limits are applied before each request, from the published prices. The Anthropic console has the exact bill; set a limit there too.
- The sound of a call is transcribed on your computer and is not stored. The transcript stays in memory until you save it. A red button shows that it is listening.
- Conversations, projects, history and cookies are stored in your user folder. Conversations and projects are not encrypted.
- A certificate that is not valid stops the page. Going on is your decision and lasts until you close the browser.
- Google gets what you search and, unless you turn suggestions off, what you type in the bar. On Windows and Linux the spelling dictionaries come from Google.
- Manwë has no telemetry. By itself it contacts GitHub (block lists, new versions), Google (dictionaries, suggestions) and Anthropic when there is a key.
- The version of Chromium comes with Electron. **Security fixes need a new version of Manwë**, so keep it up to date.
- Builds are not signed, so the trust is in this repository. Check the SHA-256.

Not covered: malware running as your own user.
