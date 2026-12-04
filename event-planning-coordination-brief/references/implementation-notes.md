# Implementation and run notes

## Initial repository condition

The starter README and supplied snapshot.schema.json were present and have not been changed. The repository also contained an original interview export, an existing skill directory, and a deliverables directory without the requested outputs. Initial inspection found the snapshots subdirectory capitalized as Snapshots; the user corrected it to lowercase snapshots before generation. Existing uncommitted changes in .codex/hooks.json, .entire/, AGENTS.md, and interviews/ were preserved.

## Runtime and dependencies

- Runtime: Node.js 24.22.3 confirmed in this workspace; ESM modules.
- Third-party dependencies: none. The implementation uses Node.js built-ins.
- Setup: ensure Node.js is available and keep the supplied schema at the repository root. No package installation is required.
- Reproduction command from repository root: node event-planning-coordination-brief/scripts/run.mjs

The skill agent retrieves each disclosed source through its intended route and updates references/run-input.json with actual results before executing the command. This boundary keeps authenticated browser access in the agent workflow and deterministic snapshot/draft generation in the local runner. The current manifest is the captured exercise run, not a substitute for future source retrieval.

## Components

- SKILL.md: invocation, source handling, approval boundaries, uncertainty policy, and the end-to-end workflow.
- scripts/run.mjs: deterministic four-draft generator, nine-stage snapshot chain, hashing, run-history retention, schema-contract checks, and failure record.
- scripts/schema-validator.mjs: dependency-free validator for the JSON Schema keywords used by the supplied snapshot schema.
- scripts/table-reader.mjs: strict CSV parsing with explicit stakeholder-confirmed field mappings; tolerates reordered columns and extra fields, and blocks missing fields, duplicate identities, and invalid values.
- scripts/self-test.mjs: synthetic-only table-reader behavior checks. These fixtures are not exercise evidence.
- references/run-input.json: this run's event facts, disclosed source routes, actual retrieval outcomes, source extracts, evidence locators, and owners.
- references/workflow-contract.md: evidence, snapshot, schedule, validation, and recovery invariants.

## Current run and limits

Run ID: project-c-20261204T021723Z; run state: blocked. The event brief/venue note, attendee signals, budget, calendar constraints, and vendor register could not be retrieved using the available web route; the optional venue video was also inaccessible. The TICC Plenary Hall page, accessibility index, and official 4F PDF were retrieved. The PDF bytes are retained under deliverables/snapshots/evidence/.

The blocked result is deliberate. It withholds a final schedule, total cost, comparison across vendor packages, and recommendation. It retains the TICC candidate as unverified, leaves its unknown total cost blank, emits an empty valid calendar, and keeps both approval gates pending. Once source access is restored, update the manifest with exact source representations, observed retrieval timestamps, stable identities, and confirmed field mappings; use a new run ID for changed inputs.

## Validation performed

The runner validates every snapshot against the supplied JSON Schema, then checks the stage sequence, shared run ID, unique snapshot IDs, predecessor hashes, cross-artifact bindings, draft hashes, and output formats. self-test.mjs covers reordered headers, unrelated extra fields, duplicate identities, missing fields, unconfirmed renamed fields, malformed CSV, and invalid integer values with clearly synthetic fixtures.

Current dependency on external access: the five required shared source records need successful retrieval and the owners must resolve the gaps before the run can move beyond blocked. No commit or push is part of the local run command.
