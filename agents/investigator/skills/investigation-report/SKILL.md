---
name: investigation-report
description: Format and checklist for writing an issue investigation report to /mnt/session/outputs/report.md. Use for every investigation.
---

# Investigation report

Write the report to `/mnt/session/outputs/report.md`. Write a first draft early and overwrite it as you learn more, so a useful report exists even if the session is stopped.

Keep it under about 800 words. The reader is an engineer who will pass the file to a coding agent.

## Template

```markdown
# <One-line title of the issue>

## Summary
2–3 sentences: what is happening, who is affected, how bad it is.

## Reported
- Who reported it and when, from the case items.
- The exact symptoms, error messages or screenshots described.

## Evidence
- Related tickets: <ID — title — status — link>
- Errors: <Sentry issue — count — first/last seen — link>
- Knowledge base: <past report or note — what it says>
- Other: logs, documents, recent changes.

## Likely cause
1. <Hypothesis> — confidence high/medium/low — why.
2. <Alternative> — confidence — why.

## Affected code
- `repo/path/to/file.ext:123` — what this code does and why it matters.

## Open questions
- What to ask the reporter or check before fixing.

## Suggested plan
1. Steps a coding agent should take to confirm the cause.
2. The likely fix, and how to test it.
```

## Checklist

- Every claim in Evidence has a link, id or file path.
- Hypotheses are ranked and each has a confidence.
- Code references include line numbers.
- If a source was unavailable or returned nothing, say so in one line under Evidence.
- No secrets or tokens in the report.
