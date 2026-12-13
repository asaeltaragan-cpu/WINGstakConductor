// Prompts the widgets type into Claude Code. Each one invokes the GStack skill and asks for
// structured output per .conductor/PROTOCOL.md, which the widgets then render.
import type { DesignVariant, OfficeHoursApproach, ReviewFinding } from '@shared/types'

const PROTO = 'Follow .conductor/PROTOCOL.md'

export const OFFICE_HOURS_QUESTIONS = [
  { id: 'demand', title: 'Demand reality', q: 'What is the strongest evidence that someone actually wants this — not "would use", but is asking, paying or hacking around it today?' },
  { id: 'status-quo', title: 'Status quo', q: 'What do people do right now instead, and what does that workaround cost them?' },
  { id: 'specificity', title: 'Desperate specificity', q: 'Name the one specific person or role who needs this most. What is their worst moment without it?' },
  { id: 'wedge', title: 'Narrowest wedge', q: 'What is the smallest version someone would use this week, even if it is embarrassing?' },
  { id: 'observation', title: 'Observation & surprise', q: 'What have you seen first-hand while watching users that surprised you?' },
  { id: 'future', title: 'Future fit', q: 'If the world keeps moving the way it is, why does this become more essential in three years, not less?' }
] as const

export function officeHoursPrompt(answers: Record<string, string>, idea: string): string {
  const lines = OFFICE_HOURS_QUESTIONS.map((q, i) => `${i + 1}. ${q.title} — ${q.q}\n   Answer: ${answers[q.id]?.trim() || '(skipped)'}`)
  return `/office-hours
${idea.trim() ? `The idea: ${idea.trim()}\n` : ''}
I have already answered the six forcing questions below, so do not ask them again. Push back where an answer is weak, then generate three distinct implementation approaches (A, B, C) with effort, risk, pros and cons, and recommend one.

${lines.join('\n')}

${PROTO} and write .conductor/office-hours.json (include my answers).`
}

export const chooseApproachPrompt = (a: OfficeHoursApproach) =>
  `Go with Approach ${a.id} — ${a.name}. Record "chosen": "${a.id}" in .conductor/office-hours.json, write the design doc, then plan the implementation and start building.`

export const reviewPrompt = (base: string) => `/review
Run an adversarial review of this branch against ${base}. Assume the code is wrong until proven otherwise: hunt for missing error handling, privacy and data-leak issues, weak authentication or 2FA flows, injection and other security holes, race conditions and missing tests. Score the code 0-10 before you change anything, auto-fix what is safe to fix, then score it again.
${PROTO} and write .conductor/review.json.`

export function applyReviewPrompt(findings: ReviewFinding[]): string {
  const keep = findings.filter((f) => f.autoFixed && f.decision !== 'rejected').map((f) => f.id)
  const revert = findings.filter((f) => f.autoFixed && f.decision === 'rejected').map((f) => `${f.id} (${f.title})`)
  const fix = findings.filter((f) => !f.autoFixed && f.decision === 'approved').map((f) => `${f.id} (${f.title})`)
  const skip = findings.filter((f) => !f.autoFixed && f.decision === 'rejected').map((f) => f.id)
  return `I went through your review findings in .conductor/review.json (see the "decision" fields).
- Keep these auto-fixes: ${keep.join(', ') || 'none'}
- Revert these auto-fixes: ${revert.join('; ') || 'none'}
- Fix these now: ${fix.join('; ') || 'none'}
- Leave these alone (accepted risk): ${skip.join(', ') || 'none'}
When done, re-score and update .conductor/review.json (${PROTO}).`
}

export const designShotgunPrompt = (brief: string, count: number) => `/design-shotgun ${brief.trim()}
Generate ${count} clearly different visual directions. ${PROTO}: save each as a self-contained HTML file under .conductor/design/ and write .conductor/design-shotgun.json.`

export function regeneratePrompt(variants: DesignVariant[], feedback: string, round: number): string {
  const ratings = variants.map((v) => `${v.label}: ${v.rating ? `${v.rating}/5` : 'unrated'}`).join(', ')
  return `/design-shotgun
Round ${round + 1}. My ratings for round ${round}: ${ratings}.
Feedback: ${feedback.trim() || '(none)'}
Keep what the highest-rated variants do well, drop what the lowest-rated ones do, and generate a new set of variants. ${PROTO}: overwrite .conductor/design-shotgun.json with "round": ${round + 1}.`
}

export const lockInPrompt = (v: DesignVariant, feedback: string) =>
  `Lock in ${v.label} (${v.file}) as the design direction${feedback.trim() ? `, with this feedback: ${feedback.trim()}` : ''}. Record "locked": "${v.id}" in .conductor/design-shotgun.json, then implement it in the real codebase (consider /design-html for production HTML).`

export const qaPrompt = (url: string) => `/qa ${url.trim()}
Test the app in a real browser with Playwright. ${PROTO}: save screenshots under .conductor/qa/ and write .conductor/qa.json with every console error, JavaScript runtime error, failed request and CSS/layout problem you find (overflow, overlap, clipping, layout shift, contrast).`

export const browsePrompt = (url: string, task: string) => `/browse ${url.trim()}
${task.trim() || 'Open the page, take a full-page screenshot and report console errors.'}
${PROTO}: save screenshots under .conductor/qa/ and write .conductor/qa.json.`

export const shipPrompt = () => '/ship'
