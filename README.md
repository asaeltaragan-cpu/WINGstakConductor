# GStack Conductor for Windows

A Windows-native desktop app for running many Claude Code agents in parallel, one per git worktree, with GUI widgets for the GStack skills (`/office-hours`, `/review`, `/design-shotgun`, `/qa`, `/browse`, `/ship`).

Electron + React + TypeScript + Tailwind + Lucide. Terminals run on `node-pty` with Windows ConPTY.

## Run it

Clone or copy the project to a **local NTFS folder** such as `C:\dev\gstack-conductor`. A cloud-synced folder like Google Drive is a bad place for `node_modules`: it holds about 400 packages and the native `node-pty` binary.

```powershell
npm install
npm run dev          # hot-reload development
npm run build; npm start   # production bundle
npm run dist         # NSIS installer in dist\
```

Requirements: Node 20+, git, and Claude Code (`claude`) on PATH. The GitHub CLI (`gh auth login`) is optional; `/ship` uses it for PR status and merging. `node-pty` 1.1 ships N-API prebuilds for win32-x64 and arm64, so you don't need Visual Studio.

npm 11 blocks dependency install scripts by default; `package.json` allows the two that matter in `allowScripts`. `npm install` also downloads the Electron binary (the `postinstall` script). If `npm run dev` fails with "Error: Electron uninstall", the download didn't finish: run `node node_modules/electron/install.js`.

## What it does

| Feature | How it works |
| --- | --- |
| **`+` New worktree** | Runs `git fetch` and then `git worktree add -b <prefix><auto-name> <root>\<repo>\<branch> origin/<base>`. It writes `.conductor\PROTOCOL.md`, adds `.conductor/` to `.git/info/exclude`, opens a ConPTY shell in the folder and starts `claude`. Right-click the button (or press Ctrl+Shift+O) to name the branch and pick the base. |
| **Parallel sessions** | Each worktree has its own shell and Claude Code process tree. Its xterm instance stays alive while hidden, so switching between 10–15 sessions is instant. Output is batched at about 60 fps and replayed from a 2 MB scrollback buffer using exact stream offsets. |
| **Gary mode (Traces)** | Tails Claude Code's own transcript (`~/.claude/projects/<encoded-path>/*.jsonl`) and shows **Thoughts** (thinking blocks), **Actions** (tool calls), **Observations** (tool results), **Decisions** (replies) and errors next to the terminal. It doesn't scrape the redrawn TUI. It also gives an exact "turn finished" signal for notifications. |
| **/office-hours** | A wizard for six forcing questions. It then shows **Approach A/B/C** cards (effort, risk, pros and cons, recommended) with a "Build Approach X" button. |
| **/review (adversarial)** | A score gauge (e.g. 6 → 8 out of 10) and findings grouped by category: error handling, privacy, auth/2FA and so on. Each finding has approve/reject toggles, which are written back to `review.json`. "Apply decisions" tells Claude which fixes to keep or revert. |
| **/design-shotgun** | Variants side by side in a 3-column grid, rendered in sandboxed iframes, with 1–5 stars, a full-size view, feedback, Regenerate and Lock in. |
| **/qa & /browse** | A Playwright screenshot viewer that also picks up gstack's own `.gstack/qa-reports` images. Its console highlights JS runtime errors (red) and CSS/layout issues (magenta), with filters. |
| **/ship bar** | Pre-merge gates: committed, pushed, up to date, PR open, checks, mergeable, review. Push, Create PR (`gh pr create --fill`) and run `/ship`. **Merge** unlocks only when every gate is green and asks for confirmation. |
| **Process lifecycle** | Stop runs `taskkill /PID <shell> /T /F`, which kills the shell and every descendant (`claude.exe`, `node.exe`, browsers). Quitting the app does the same for every session synchronously. Child PIDs are saved, so shells left behind by a crash are cleaned up on the next start (only if the PID still belongs to a shell executable). |
| **Tray & notifications** | Tray menu lists sessions and shows a red badge when one needs attention. Windows toasts fire when a turn finishes in a session you aren't looking at, when QA fails, or on an unexpected exit. Closing the window keeps sessions running in the tray (configurable). |
| **Settings** | Repositories, worktree root, branch prefix, base branch, shell (PowerShell, pwsh, cmd or WSL2 with optional distro), `claude` command and extra args, notifications, idle timeout. Setting an **Anthropic API key** is optional: it is encrypted with Electron safeStorage (Windows DPAPI), never sent to the window, and passed to sessions as `ANTHROPIC_API_KEY` (through `WSLENV` for WSL). |
| **Windows paths** | `C:\…`, `c:/…`, `/c/…` (Git Bash), `/mnt/c/…` (WSL) and `\\wsl.localhost\…` are all normalized. WSL sessions start with `wsl.exe --cd /mnt/c/…`. Their transcripts are located with `wslpath -w ~`. |

### How the widgets get structured data

GStack skills print to the terminal. They don't produce JSON. Each widget's button types a prompt into Claude Code that runs the skill and adds *"Follow .conductor/PROTOCOL.md"*. That file, written into every worktree, defines the JSON Claude must write:

```
.conductor/office-hours.json    approaches A/B/C
.conductor/review.json          scores + findings (+ your approve/reject decisions)
.conductor/design-shotgun.json  variants (.conductor/design/*.html|png) + ratings
.conductor/qa.json              screenshots, console, issues
```

The main process polls these files and pushes them to the UI. Polling is used instead of `fs.watch` because watch events are unreliable on mapped drives, cloud folders and `\\wsl.localhost`. Files are served to the UI through a `conductor://` protocol that refuses any path outside the session's worktree.

## Architecture

```
src/
  shared/            pure code used everywhere (unit-tested)
    types.ts           Session, Settings, TraceEvent, widget artifact schemas
    ipc.ts             IPC channel names
    paths.ts           Windows <-> WSL path conversion, Claude project-dir encoding
    traceParser.ts     transcript JSONL -> trace events; log line classifier
  main/              Electron main process
    index.ts           window (native Windows caption buttons), IPC, conductor:// protocol, lifecycle
    sessions.ts        SessionManager: ConPTY shells, buffering, idle detection, prompt injection
    git.ts             worktree add/list/remove, /ship status via git + gh
    transcripts.ts     transcript tailer -> Gary-mode traces + turn-end signal
    artifacts.ts       .conductor/*.json watcher, QA-failure detection
    processTree.ts     taskkill /T, PID persistence, orphan cleanup
    settings.ts        settings/sessions JSON (atomic writes), DPAPI-encrypted API key
    tray.ts, icon.ts   tray menu, toasts, runtime-generated PNG icon
    protocol.ts        PROTOCOL.md contents
  preload/index.ts   typed contextBridge API (window.api)
  renderer/src/
    App.tsx            layout + shortcuts
    store.ts           zustand state, event wiring
    terminals.ts       persistent xterm.js instances
    components/        TitleBar, Sidebar, TerminalPane, RightPanel, TracePanel, dialogs
    widgets/           OfficeHours, AdversarialReview, DesignShotgun, QAInspector, ShipBar, prompts.ts
tests/               node:test suites for paths and the trace parser
```

The renderer runs with `contextIsolation` and without `nodeIntegration`. All process, git and file access goes through the preload API.

## Keyboard shortcuts

`Ctrl+Shift+N` new worktree · `Ctrl+Shift+O` new worktree dialog · `Ctrl+1…9` switch session · `Ctrl+,` settings · `Ctrl+Shift+B` toggle the GStack panel · in a terminal, `Ctrl+C` copies when text is selected, otherwise it interrupts.

## Development and testing

```powershell
npm run typecheck
npm test
```

Set `CONDUCTOR_USER_DATA` to run against a separate profile instead of `%APPDATA%\GStack Conductor`. Set `CLAUDE_CONFIG_DIR` to point the trace tailer at another Claude config folder.

## Known limits

- The widgets depend on Claude following `PROTOCOL.md`. If a run doesn't write the JSON, the result is still in the terminal and in Traces, but the widget stays empty.
- Thought cards appear only when Claude Code's extended thinking is on, because the transcript contains thinking blocks only then.
- Tested on Windows 11 with PowerShell sessions: worktree creation, ConPTY output, traces, every widget, Stop and quit cleanup. Not yet tested end to end: a live `claude` session, WSL2 sessions, the `gh` PR and merge flow, and the packaged NSIS installer.
