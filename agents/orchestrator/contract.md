# Orchestrator contract

What the orchestrator is given, what it must return, and what is rejected.

Feature-4 · SCRUM-35. The orchestrator is the only component that reasons across
both sources at once; everything else has already produced clean items by the time
it runs.

---

## Input

```json
{
  "today": "2026-12-04",
  "workload": {
    "dueWithin48h": 3,
    "dueWithin7d": 9
  },
  "items": [
    {
      "id": "42a050a4-e2bc-80e7-8d52-d61d6f92267a",
      "title": "apply to 10 spring weeks",
      "due": "2026-12-09",
      "start": "",
      "end": "",
      "status": "not started",
      "module": "APPLICATIONS",
      "source": "notion"
    },
    {
      "id": "1a2315eae7c8c835",
      "title": "Registration confirmed for AI with Python, Week 4",
      "due": "",
      "start": "2026-12-08T18:00",
      "end": "2026-12-08T19:30",
      "status": "",
      "module": "",
      "source": "gmail"
    }
  ]
}
```

- **`today`** — the model has no clock of its own, and "due in 2 days" depends on it.
- **`workload`** — counted by us, not by the model. Counting is arithmetic, and the
  model should not be asked to do arithmetic it can get wrong.
  - `dueWithin48h` — items whose `due` or `start` falls in the next 2 days
  - `dueWithin7d` — items whose `due` or `start` falls in the next 7 days
- **`items`** — the merged output of the Notion and Gmail agents, unchanged.

## Output

```json
{
  "items": [
    { "id": "42a050a4-...", "label": "needs attention", "reason": "Due in 5 days and 9 things are due this week." },
    { "id": "1a2315ea...", "label": "urgent", "reason": "Starts in 4 days, and 9 things are due this week." }
  ]
}
```

Only `id`, `label` and `reason`. The orchestrator never returns titles or dates —
those are already correct, and a model rewriting them is a risk with no benefit.

### The three labels

| Label | Meaning | Typical trigger |
|---|---|---|
| `urgent` | do it now | overdue; due within 48 h; event starting within 24 h; or workload escalation |
| `needs attention` | look at it soon | due within 7 days; needs a reply with no date |
| `handled` | nothing left to do | status is `done` |

**Workload escalation:** if `dueWithin48h` is 5 or more, everything due within
7 days also becomes `urgent`.

### The `reason`

One short sentence that names the factor used — deadline, workload or status.
It is shown next to the label, so the user can see *why* and disagree with it.

- Good: `Overdue by 3 days.` · `Due tomorrow, and 6 things are due this week.` · `Marked done in Notion.`
- Bad: `This is urgent.` (restates the label) · `It looks important.` (invents a factor)

## Validation

| Case | Result |
|---|---|
| `id` not present in the input | **rejected** — the model invented an item |
| `label` not one of the three | **rejected** |
| item missing `label` or `reason` | **rejected** — a missing label would render as unlabelled, which reads as "no opinion" |
| same `id` returned twice | first wins, duplicate ignored |
| item in the input with no output row | **rejected** — every item must be labelled |

Rejection of a whole response is deliberate: a partially labelled list is harder to
trust than an obviously broken one, and the fixed rules (SCRUM-40) can label
everything instead.

## Not part of this contract

- Where the labels are displayed (a separate ticket)
- How the model decides (the prompt, SCRUM-38)
- What happens when the model fails (the rules fallback, SCRUM-40)
