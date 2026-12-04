# Workflow contract

The runner writes one JSON snapshot for each schema stage. All snapshots share a run ID, have unique IDs, and link to the previous file with its SHA-256 from stage 02 onward. Each stage records consumed and produced record IDs. Source facts and resolutions are traceable through evidence IDs and decision records.

## Retrieval

Record each attempted source, including inaccessible sources. A captured source entry includes its stable source ID, role, disclosed URL, retrieval status and timestamp, locator, version metadata, content type, content hash when bytes/text were obtained, permitted excerpt, local evidence path when present, and observations. A request failure is not evidence about the missing source's contents. The current run's attempt time is actual wall-clock UTC; the exercise business clock remains a separate frozen input.

Do not record private attendee contact or medical details in general snapshots or outputs. The source capture may preserve only an aggregate or redacted representation where access and retention rules allow it.

## Schedule and options

Model setup, event activities, transitions, vendor teardown, and dependencies as distinct rows/events. Do not infer an event time from a date alone. Proposed calendar events are tentative and include explicit Asia/Taipei timezone. If no time is supported, emit an empty valid VCALENDAR with a reason in the plan.

Compare options with the same planning headcount and retain quote identity, category, capacity, dates, scope, conditions, costs, evidence, tradeoffs, unresolved items, and approval state. A missing price remains blank with its reason. Mark an option feasible only when all known hard constraints pass; use conditional or unverified when a required fact is unresolved.

## Validation and recovery

Validate schema-required fields, sequence, shared run ID, unique snapshot IDs, predecessor hashes, evidence references, CSV columns and values, ICS structure, draft labels, and cross-artifact amounts/dates/options. Stage 09 stores exact paths, hashes, and validation outcomes after the files are written.

For material changes, archive the previous run before replacing current outputs; identify the prior run, changed sources/decisions, reason, and affected dependencies in stage 01. Re-evaluate affected calculations, options, decisions, approvals, and drafts. Reuse prior media only when its hash matches and its provenance remains resolvable. Revalidate after any repair.
