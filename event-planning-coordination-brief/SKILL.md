---
name: event-planning-coordination-brief
description: Build traceable, change-aware event option comparisons and review drafts from disclosed source records, preserving uncertainty and human approval boundaries.
---

# Event planning and coordination brief

Use this skill when event plans must stay consistent as attendee signals, quotes, schedules, budgets, or venue information change.

## Inputs and authority

Read the current event requirements and the source manifest at the paths supplied by the user. The manifest must identify source URLs, source roles, identities, field meanings, business clock, real retrieval time policy, owners, constraints, and any source-specific access route. Treat stakeholder definitions as authoritative for interpreting records. If a required definition or source is missing, preserve the gap and ask its owner; do not infer a replacement.

Do not conduct or simulate stakeholder interviews. Only use actual user-provided interview exports. Never include private attendee contact or medical details in general artifacts; report only aggregate needs and resolution status.

## Run

From the repository root, execute:

```sh
node event-planning-coordination-brief/scripts/run.mjs
```

The skill agent attempts each disclosed source through its intended access route, records retrieval outcomes, actual observation times, preserved extracts and hashes in `event-planning-coordination-brief/references/run-input.json`, then runs the deterministic generator. The runner reads that capture manifest and writes the nine linked snapshots and four review drafts under `deliverables/`. It uses Node.js built-ins only. Authentication-restricted sources must be supplied through their intended access route and captured source export, never replaced with guessed or undisclosed data.

## Workflow

1. Establish scope, the frozen business clock, objectives, owners, review gates, privacy boundaries, and any prior run being superseded.
2. Retrieve every disclosed structured, web, image/PDF, video, and calendar source. Preserve the actual source representation or permitted extracts, retrieval time, status, locator, version metadata, and SHA-256. Preserve successful image/PDF bytes used for spatial claims under `deliverables/snapshots/evidence/`.
3. Interpret fields using disclosed definitions and stable identities. Use `scripts/table-reader.mjs` with explicit stakeholder-confirmed field mappings for structured CSVs. Accept reordered columns/records and unrelated extra columns. Hold missing required fields, duplicate identities, invalid values, or incompatible meanings as unresolved; never guess renamed fields.
4. Build the planning baseline with distinct headcount concepts, complete activities, durations, transitions, dependencies, category allocations, capacities, accessibility evidence, and explicit uncertainty.
5. Compare materially different options, preserving rejected choices and reasons. Costs are integer TWD; unknown amounts stay blank. Feasibility must be evidence-based and consider hard constraints, not price alone.
6. Record recommendations, decisions, and approval states. Only a recorded human decision can change an approval from pending.
7. Propagate changes through all affected drafts. Before a material new run, archive the prior current run under `deliverables/history/<run_id>/`; never reuse stale output as current.
8. Validate the written artifacts and their hashes after generation. Keep calendars and communications as drafts; never book, pay, invite, publish to a production calendar, or commit to a vendor.

## Uncertainty and status

Use only the schema's run, retrieval, feasibility, and approval states. Keep source facts, assumptions, planned actions, and observed completions distinct. Missing or conflicting data is unknown, never zero, confirmed, or approved. If a required source is inaccessible, continue independent supported work but withhold dependent claims. Return partial or blocked results with owners and evidence needed to resolve them. On unrecoverable failure, write `deliverables/failure.json` and do not claim a completed run.

Read [workflow-contract.md](references/workflow-contract.md) for snapshot linkage, validation, calendar, and change-management details. The current run's captured source outcomes and interview-derived inputs are in [run-input.json](references/run-input.json); replace/update them only from new observed evidence before a material run. Read the supplied repository `snapshot.schema.json` as the governing schema; do not modify it to fit implementation output.
