// The contract between Claude Code (running GStack skills) and the GUI widgets.
// Written to <worktree>\.conductor\PROTOCOL.md; widget prompts point Claude at it.

export const PROTOCOL_MD = `# GStack Conductor artifact protocol

This worktree is driven by GStack Conductor for Windows. When a prompt asks you to
"follow .conductor/PROTOCOL.md", write the result of the skill as JSON to the file
named below (UTF-8, no comments, overwrite the whole file). The GUI watches this
folder and renders the files live. Paths inside the JSON are relative to the worktree
root and use forward slashes. Keep running the skill normally in the terminal as well.

## .conductor/office-hours.json  (after /office-hours)
{ "answers": { "<question id>": "<answer>" },
  "approaches": [ { "id": "A", "name": "...", "summary": "...", "effort": "S|M|L",
                    "risk": "low|medium|high", "pros": ["..."], "cons": ["..."],
                    "recommended": true } ] }

## .conductor/review.json  (after /review or an adversarial review)
{ "scoreBefore": 6, "scoreAfter": 8, "summary": "...",
  "findings": [ { "id": "F1", "category": "error-handling|privacy|auth|security|perf|tests|other",
                  "severity": "critical|high|medium|low", "title": "...", "detail": "...",
                  "file": "src/x.ts", "line": 42, "autoFixed": true } ] }
Scores are 0-10. Mark autoFixed true only for fixes you actually applied.

## .conductor/design-shotgun.json  (after /design-shotgun)
{ "round": 1,
  "variants": [ { "id": "v1", "label": "Variant A", "description": "...",
                  "file": ".conductor/design/v1.html" } ] }
Each variant file is a self-contained HTML page (inline CSS, no external requests)
or a PNG/JPG screenshot. Produce three variants unless asked otherwise.

## .conductor/qa.json  (after /qa or /browse)
{ "url": "http://localhost:3000", "passed": false, "healthScore": 72,
  "screenshots": [ { "file": ".conductor/qa/home.png", "caption": "Home, 1280px", "ts": 0 } ],
  "console": [ { "level": "error|warning|info|log", "text": "...", "source": "app.js:10" } ],
  "issues": [ { "type": "js|css|network|a11y|functional|other", "message": "...",
                "selector": ".nav", "screenshot": ".conductor/qa/nav.png" } ] }
Save Playwright screenshots under .conductor/qa/.

## Feedback files written by the GUI (read them when asked)
- .conductor/review.json "decision" fields: approved | rejected per finding.
- .conductor/design-shotgun.json "rating" (1-5) per variant and "feedback".
`
