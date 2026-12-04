#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, copyFileSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSchema } from "./schema-validator.mjs";

const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(skillDir, "..");
const inputPath = path.join(skillDir, "references", "run-input.json");
const snapshotDir = path.join(root, "deliverables", "snapshots");
const evidenceDir = path.join(snapshotDir, "evidence");
const outputDir = path.join(root, "deliverables");
const schemaPath = path.join(root, "snapshot.schema.json");
const stageFiles = [
  "01-scope-and-approval-gates.json", "02-source-capture.json",
  "03-constraint-model.json", "04-planning-baseline.json",
  "05-option-generation.json", "06-feasibility-testing.json",
  "07-decision-and-approval.json", "08-draft-propagation.json",
  "09-publication-validation.json"
];
const stageNames = ["scope-and-approval-gates", "source-capture", "constraint-model", "planning-baseline", "option-generation", "feasibility-testing", "decision-and-approval", "draft-propagation", "publication-validation"];
const csvHeader = ["option_id", "quote_ids", "planning_people", "cost_twd", "currency", "feasibility", "availability_status", "evidence_ids", "tradeoffs", "unresolved", "approval_status"];
const sha = (b) => "sha256:" + createHash("sha256").update(b).digest("hex");
const fileSha = (p) => sha(readFileSync(p));
const isoNow = () => new Date().toISOString();
const rel = (p) => path.relative(root, p).replaceAll("\\", "/");
const jsonWrite = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + "\n", "utf8");
const textWrite = (p, v) => writeFileSync(p, v.endsWith("\n") ? v : v + "\n", "utf8");
const escCsv = (v) => {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
};
const csvLine = (values) => values.map(escCsv).join(",");
const uniq = (items) => [...new Set(items.filter(Boolean))];
const rec = (id, summary, evidence_ids = [], owner = null, rationale = null) => ({ id, summary, evidence_ids: uniq(evidence_ids), owner, rationale });
const decision = (id, summary, evidence_ids, rationale, tradeoffs) => ({ id, summary, evidence_ids: uniq(evidence_ids), rationale, tradeoffs });
const artifactRecord = (id, p, validation_status = "valid") => ({ id, path: rel(p), sha256: fileSha(p), validation_status });
function requireValue(cond, message) { if (!cond) throw new Error(message); }
let currentStage = "input-validation";
let input = {};
process.on("uncaughtException", (error) => {
  const failurePath = path.join(outputDir, "failure.json");
  let availableEvidence = [];
  try {
    const source2 = path.join(snapshotDir, stageFiles[1]);
    if (existsSync(source2)) availableEvidence = (JSON.parse(readFileSync(source2, "utf8")).state.sources || []).filter(s => s.retrieval_status === "retrieved").map(s => s.id);
  } catch {}
  try {
    mkdirSync(outputDir, { recursive: true });
    jsonWrite(failurePath, {
      run_id: input?.run_id || "unknown",
      observed_at: isoNow(),
      error: String(error?.stack || error),
      affected_stage: currentStage,
      available_evidence: availableEvidence,
      affected_artifacts: ["deliverables/snapshots/", "deliverables/vendor-comparison.csv", "deliverables/event-plan.md", "deliverables/event-calendar.ics", "deliverables/draft-communications.md"],
      next_owner: "Delivery owner for missing source access; implementation owner for runner errors",
      recovery_action: "Preserve this failure record, resolve the named error or source gap, use a new run_id for changed planning inputs, and regenerate/revalidate all dependent artifacts."
    });
  } catch (writeError) {
    process.stderr.write("Could not write failure.json: " + String(writeError) + "\n");
  }
  process.stderr.write(String(error?.stack || error) + "\n");
  process.exit(1);
});

input = JSON.parse(readFileSync(inputPath, "utf8"));
requireValue(input.schema_version === "event-planning-input/1", "Unsupported input schema_version.");
requireValue(input.run_id && input.business_clock && Array.isArray(input.sources) && input.sources.length, "Input must include run_id, business_clock, and sources.");
requireValue(existsSync(schemaPath), "Supplied snapshot.schema.json is missing.");
const schema = JSON.parse(readFileSync(schemaPath, "utf8"));
requireValue(schema.$id && schema.properties?.schema_version?.const === "event-coordination-stage-snapshot/2", "Unexpected snapshot schema; refusing to generate snapshots.");
const inputHash = fileSha(inputPath);
let priorSnapshotIds = null;
mkdirSync(snapshotDir, { recursive: true });
mkdirSync(evidenceDir, { recursive: true });

function archivePreviousRun() {
  const first = path.join(snapshotDir, stageFiles[0]);
  if (!existsSync(first)) return null;
  let oldRun;
  try { oldRun = JSON.parse(readFileSync(first, "utf8")).run_id; } catch { return null; }
  if (!oldRun) return null;
  if (oldRun === input.run_id) {
    const previous = JSON.parse(readFileSync(first, "utf8"));
    if (previous.state?.input_hash !== inputHash) throw new Error("Planning inputs changed without a new run_id. Archive this run and assign a new run_id before continuing.");
    priorSnapshotIds = stageFiles.map((name, i) => {
      try { return JSON.parse(readFileSync(path.join(snapshotDir, name), "utf8")).snapshot_id; }
      catch { return input.run_id + "-snapshot-0" + (i + 1); }
    });
    return null;
  }
  const history = path.join(outputDir, "history", oldRun);
  mkdirSync(history, { recursive: true });
  for (const name of stageFiles) {
    const from = path.join(snapshotDir, name);
    if (existsSync(from)) copyFileSync(from, path.join(history, name));
  }
  if (existsSync(evidenceDir)) {
    const dest = path.join(history, "evidence");
    mkdirSync(dest, { recursive: true });
    for (const name of readdirSync(evidenceDir)) {
      const from = path.join(evidenceDir, name);
      if (statSync(from).isFile()) copyFileSync(from, path.join(dest, name));
    }
  }
  for (const name of ["vendor-comparison.csv", "event-plan.md", "event-calendar.ics", "draft-communications.md", "failure.json"]) {
    const from = path.join(outputDir, name);
    if (existsSync(from)) copyFileSync(from, path.join(history, name));
  }
  return oldRun;
}
const supersedes = archivePreviousRun();
const runId = input.run_id;
const createdAt = isoNow();
const snapshotIds = priorSnapshotIds || stageFiles.map((_, i) => runId + "-snapshot-0" + (i + 1));
const sourceEvidence = new Map();
const sources = [];
const knownOwners = input.owners || {};
const missingRequired = input.sources.filter(s => ["event-brief", "attendee-signals", "budget", "calendar", "vendor-record"].includes(s.role) && s.status !== "retrieved");
const overallStatus = missingRequired.length ? "blocked" : "partial";
const extracts = [];

for (const s of input.sources) {
  const sourceTime = s.retrieved_at || input.retrieval_observed_at || createdAt;
  const evidenceId = "EV-" + s.id;
  const localReference = s.local_reference ? path.resolve(root, s.local_reference) : null;
  let contentHash = null;
  const capturedText = s.excerpt || "";
  if (localReference && existsSync(localReference)) {
    contentHash = fileSha(localReference);
  } else if (capturedText) {
    contentHash = sha(Buffer.from(capturedText, "utf8"));
  }
  if (capturedText) extracts.push({
    source_id: s.id, evidence_id: evidenceId, url: s.url,
    retrieved_at: sourceTime, locator: s.locator, excerpt: capturedText,
    hash_scope: localReference && existsSync(localReference) ? "separately preserved excerpt UTF-8 bytes; source content hash covers captured media bytes" : "preserved excerpt UTF-8 bytes",
    excerpt_sha256: sha(Buffer.from(capturedText, "utf8"))
  });
  sourceEvidence.set(s.id, evidenceId);
  sources.push({
    id: s.id,
    summary: s.observation || "Source attempt captured.",
    evidence_ids: [evidenceId],
    owner: s.owner || null,
    source_role: s.role,
    url: s.url,
    locator: s.locator || "disclosed source route",
    retrieved_at: sourceTime,
    retrieval_status: s.status,
    content_type: s.content_type || "unknown",
    version_metadata: s.version_metadata ?? null,
    content_hash: contentHash,
    hash_scope: contentHash ? (localReference && existsSync(localReference) ? "captured source bytes" : "preserved excerpt UTF-8 bytes") : null,
    local_reference: localReference && existsSync(localReference) ? rel(localReference) : (capturedText ? "deliverables/snapshots/evidence/source-extracts.json" : null),
    observations: [{
      id: "OBS-" + s.id,
      summary: s.observation || "Retrieval attempt recorded.",
      locator: { kind: "other", value: s.locator || "disclosed source route" }
    }]
  });
}

const interviewId = "EV-SRC-INTERVIEW";
const interviewPath = path.join(root, "interviews", "interview-01-C.md");
if (existsSync(interviewPath)) {
  sources.push({
    id: "SRC-INTERVIEW-01-C",
    summary: "Original user-confirmed stakeholder interview export; recorded answers are authoritative.",
    evidence_ids: [interviewId],
    owner: null, source_role: "other", url: "interviews/interview-01-C.md",
    locator: "complete original Work Sim Markdown export", retrieved_at: createdAt,
    retrieval_status: "retrieved", content_type: "text/markdown",
    version_metadata: { local_file: true }, content_hash: fileSha(interviewPath),
    local_reference: rel(interviewPath),
    observations: [{ id: "OBS-INTERVIEW-01-C", summary: "Stakeholder business definitions and approvals were captured from the complete interview export.", locator: { kind: "section", value: "complete interview export" } }]
  });
}
const floor = input.sources.find(s => s.id === "SRC-TICC-4F-PLAN");
const floorEvidence = floor ? sourceEvidence.get(floor.id) : null;
const venue = input.sources.find(s => s.id === "SRC-TICC-PLENARY");
const venueEvidence = venue ? sourceEvidence.get(venue.id) : null;
const objectiveEv = interviewId;

jsonWrite(path.join(evidenceDir, "source-extracts.json"), {
  note: "Permitted extracts used by this run. Excerpt hashes cover excerpt bytes; the floor-plan content hash covers captured PDF bytes. No private attendee contact or medical details are retained.",
  sources: extracts
});

const idAt = (n) => snapshotIds[n - 1];
const snapshot = (n, stage, status, consumed, produced, state, unresolved = [], decisions = []) => ({
  schema_version: "event-coordination-stage-snapshot/2", snapshot_id: idAt(n), run_id: runId,
  stage, sequence: n, created_at: createdAt, status,
  predecessor: n === 1 ? null : {
    snapshot_id: idAt(n - 1),
    path: "deliverables/snapshots/" + stageFiles[n - 2],
    sha256: fileSha(path.join(snapshotDir, stageFiles[n - 2]))
  },
  consumed_record_ids: consumed, produced_record_ids: produced,
  state: { run_status: overallStatus, ...state }, unresolved, decisions
});
const writeSnapshot = (n, stage, status, consumed, produced, state, unresolved = [], decisions = []) => {
  const p = path.join(snapshotDir, stageFiles[n - 1]);
  jsonWrite(p, snapshot(n, stage, status, consumed, produced, state, unresolved, decisions));
  return p;
};
const unresolved = (id, summary, owner, evidence_ids = []) => rec(id, summary, evidence_ids.filter(Boolean), owner);
const sourceIds = sources.map(s => s.id);
const event = input.event;

currentStage = stageNames[0];
writeSnapshot(1, stageNames[0], "complete", [], ["SCOPE-01"], {
  objective: event.objective, decision_deadline: event.date_decision_deadline,
  owners: [knownOwners.plan_date_venue || "Operations", knownOwners.budget || "Relevant category budget owners", knownOwners.programme || "Programme owner", knownOwners.source_gaps || "Delivery owner"],
  approval_gates: ["Operations approves the plan, date, and venue.", "Each category budget owner approves its category spending.", "Humans alone book vendors, send invitations, and publish calendar events."],
  business_clock: input.business_clock, actual_source_retrieval_times_are_separate: true,
  generator_hash: fileSha(fileURLToPath(import.meta.url)),
  privacy_boundary: "No private attendee contact or medical details in general artifacts.",
  input_hash: inputHash,
  supersedes_run_id: supersedes, changed_source_ids: input.changed_source_ids || [], change_reason: input.change_reason || null,
  scope_record: rec("SCOPE-01", "Review-ready Fellowship Demo Day planning package; all external actions remain drafts.", [objectiveEv], "Operations")
}, [unresolved("GAP-AUTH-01", "Operations plan/date/venue approval is not granted by the interview; approval remains pending.", "Operations", [objectiveEv])]);

currentStage = stageNames[1];
writeSnapshot(2, stageNames[1], "partial", ["SCOPE-01"], sourceIds, {
  sources,
  capture_manifest: "event-planning-coordination-brief/references/run-input.json",
  source_extracts_path: "deliverables/snapshots/evidence/source-extracts.json",
  evidence_paths: floor?.local_reference && existsSync(path.resolve(root, floor.local_reference)) ? [{
    evidence_id: floorEvidence, path: floor.local_reference, locator: floor.locator,
    page: 1, sha256: fileSha(path.resolve(root, floor.local_reference))
  }] : [],
  failed_attempts: input.sources.filter(s => s.status !== "retrieved").map(s => ({
    source_id: s.id, url: s.url, retrieved_at: s.retrieved_at || input.retrieval_observed_at || createdAt,
    retrieval_status: s.status, exact_gap: s.observation
  }))
}, input.sources.filter(s => s.status !== "retrieved").map(s => unresolved(
  "GAP-" + s.id, s.observation || "Source was not retrieved.", s.owner || "Source owner", [sourceEvidence.get(s.id)]
)));

const unknownRecords = [
  unresolved("UNK-ATTENDANCE", "Actual registrations, walk-in forecast, and validated attendee counts are unavailable; 245 is planning capacity only.", "Operations", [sourceEvidence.get("SRC-ATTENDEE-SIGNALS"), objectiveEv]),
  unresolved("UNK-BUFFER", "The stakeholder reported no universal attendance buffer policy and possible future intake changes; no buffer is applied.", "Operations", [sourceEvidence.get("SRC-ATTENDEE-SIGNALS"), objectiveEv]),
  unresolved("UNK-BUDGET-CATEGORIES", "Category allocations, approval limits, and committed category costs are unavailable.", "Relevant category budget owners", [sourceEvidence.get("SRC-BUDGET"), objectiveEv]),
  unresolved("UNK-PROGRAMME-CALENDAR", "Complete calendar windows and record meanings are unavailable; demos cannot yet be placed around the fixed keynote.", "Operations", [sourceEvidence.get("SRC-CALENDAR-CONSTRAINTS"), objectiveEv]),
  unresolved("UNK-VENDOR-QUOTES", "Quote identities, scopes, capacities, availability, terms, and prices were not retrieved.", "Operations", [sourceEvidence.get("SRC-VENDOR-REGISTER")]),
  unresolved("UNK-VENUE-AVAILABILITY", "TICC public slot rates are not date availability, an event quote, or the required slot count.", "Operations", [venueEvidence])
];
currentStage = stageNames[2];
writeSnapshot(3, stageNames[2], "partial", ["SCOPE-01", ...sourceIds], ["MODEL-01"], {
  model_record: rec("MODEL-01", "Constraint model records stakeholder rules, retrieved venue facts, and source gaps.", [objectiveEv, ...sourceIds.map(id => sourceEvidence.get(id))], "Operations"),
  hard_constraints: [
    rec("HC-BUDGET", "Overall planning ceiling is TWD 520,000; category limits also apply and require owner approval if exceeded.", [objectiveEv, sourceEvidence.get("SRC-BUDGET")], "Budget owners"),
    rec("HC-DATE", "Primary date 17 October 2026; 24 October is a discussed fallback, not an approved alternative.", [objectiveEv], "Operations"),
    rec("HC-ACCESS", "Accessibility and safety are hard constraints; feature presence on a plan alone does not establish event-specific sufficiency.", [objectiveEv, floorEvidence], "Operations"),
    rec("HC-PROGRAMME", "Keynote 10:00-11:00; 12 demos of 10 minutes each with separate 3-minute changeovers; vendor teardown by 18:30.", [objectiveEv], "Programme owner")
  ],
  preferences: [rec("PREF-OBJECTIVE", "Objectives and audience precede supplier selection; compare scope, price, capacity, date fit, and hard constraints.", [objectiveEv], "Operations")],
  assumptions: [rec("ASM-CLOCK", "Use the assignment's frozen business clock 26 August 2026, 12:00 Asia/Taipei; record actual source times separately.", [objectiveEv])],
  unknowns: unknownRecords, conflicts: [],
  interpretation_rules: ["Do not treat planning capacity as confirmed attendance.", "Accessibility and dietary needs overlap headcount groups.", "Quotes are package prices, not per-person rates.", "Missing or conflicting data remains unknown, never zero or approved."]
}, unknownRecords);

const scheduleDependencies = [
  rec("SCH-READY", "Readiness target is 09:30; setup duration and room-access window are unavailable.", [objectiveEv, sourceEvidence.get("SRC-CALENDAR-CONSTRAINTS")], "Operations"),
  rec("SCH-KEYNOTE", "Fixed keynote is 10:00-11:00.", [objectiveEv], "Programme owner"),
  rec("SCH-DEMOS", "Twelve demos each require 10 presentation minutes and a separate 3-minute changeover; placement and remaining programme blocks are unavailable.", [objectiveEv, sourceEvidence.get("SRC-CALENDAR-CONSTRAINTS")], "Programme owner"),
  rec("SCH-TEARDOWN", "Vendor teardown must clear by 18:30.", [objectiveEv, sourceEvidence.get("SRC-CALENDAR-CONSTRAINTS")], "Operations"),
  rec("SCH-WALKTHROUGH", "Accessibility walkthrough planned for 25 September after venue confirmation; confirmation remains pending.", [objectiveEv], "Operations")
];
currentStage = stageNames[3];
writeSnapshot(4, stageNames[3], "blocked", ["MODEL-01"], ["BASE-01"], {
  baseline_record: rec("BASE-01", "Planning baseline is partial and cannot be validated until required attendance, budget, calendar, and vendor evidence is available.", [objectiveEv, ...unknownRecords.flatMap(x => x.evidence_ids)], "Operations"),
  headcount_basis: [rec("HC-245", event.headcount_note, [objectiveEv, sourceEvidence.get("SRC-ATTENDEE-SIGNALS")], "Operations")],
  schedule_dependencies: scheduleDependencies,
  budget_baseline: [rec("BUDGET-CEILING", "TWD 520,000 overall ceiling. The stakeholder said original commitments start at zero; the unavailable budget sheet leaves current commitments, category allocations, limits, and estimated costs unverified.", [objectiveEv, sourceEvidence.get("SRC-BUDGET")], "Budget owners")],
  accessibility_baseline: [rec("ACCESS-MAP", "Official 4F plan marks accessible features; it does not verify continuous routes or this event's layout.", [floorEvidence], "Operations")],
  baseline_validity: "partial; depends on unavailable attendee, budget, calendar, and vendor records"
}, unknownRecords);

const optionId = "VENUE-TICC-PLENARY";
currentStage = stageNames[4];
writeSnapshot(5, stageNames[4], "blocked", ["BASE-01"], [optionId], {
  options: [rec(optionId, "TICC Plenary Hall is a disclosed venue candidate. Its official page lists 3,122 fixed seats and TWD 170,000 per weekend slot; availability, total slots, event quote, and operating conditions remain unresolved.", [venueEvidence, floorEvidence], "Operations")],
  rejected_early: [],
  generation_limit: "No materially different vendor package or alternate venue can be grounded without the event brief, attendee, budget, calendar, and vendor records."
}, [unresolved("GAP-OPTIONS", "Source-backed alternatives are unavailable; do not invent competing venues or quotations.", "Operations", [sourceEvidence.get("SRC-EVENT-BRIEF"), sourceEvidence.get("SRC-VENDOR-REGISTER")])]);

currentStage = stageNames[5];
writeSnapshot(6, stageNames[5], "blocked", [optionId, "BASE-01"], ["FEAS-TICC-01"], {
  option_results: [{
    id: "FEAS-TICC-01", summary: "TICC Plenary Hall candidate", evidence_ids: [venueEvidence, floorEvidence],
    feasibility: "unverified",
    checks: [
      { id: "capacity", result: "public capacity exceeds the 245 planning-capacity figure, but room layout and validated attendance basis remain unresolved" },
      { id: "date_availability", result: "unverified; no availability confirmation" },
      { id: "budget", result: "unverified; standard weekend slot price is not a total for unknown event duration and scope" },
      { id: "accessibility_safety", result: "unverified for this event; map marks features but layout, continuous route, operations, and services are not established" },
      { id: "programme", result: "unverified; full calendar constraints unavailable" }
    ]
  }],
  unresolved_conditions: unknownRecords
}, unknownRecords);

currentStage = stageNames[6];
writeSnapshot(7, stageNames[6], "blocked", ["FEAS-TICC-01"], ["DEC-DEFER-01", "APR-OPS-01", "APR-BUDGET-01"], {
  recommendation: null,
  tradeoffs: [rec("TRD-01", "TICC has public capacity and a slot rate, but source gaps prevent a comparison of event cost, availability, complete programme fit, and event-specific access/safety.", [venueEvidence, floorEvidence, ...unknownRecords.flatMap(x => x.evidence_ids)], "Operations")],
  learner_decisions: [decision("DEC-DEFER-01", "Defer venue/vendor recommendation pending required source records and owner confirmation.", [venueEvidence, ...unknownRecords.flatMap(x => x.evidence_ids)], "Required sources are missing and the interview assigns approval to humans.", ["Avoids inventing a quote, availability, or approval.", "Delays a final plan until Operations and budget owners resolve the gaps."])],
  approval_requirements: [
    { ...rec("APR-OPS-01", "Operations approval required for plan, date, and venue.", [objectiveEv], "Operations"), status: "pending" },
    { ...rec("APR-BUDGET-01", "Each budget owner reviews category spending; explicit approval is required above a category limit.", [objectiveEv, sourceEvidence.get("SRC-BUDGET")], "Relevant category budget owners"), status: "pending" }
  ]
}, unknownRecords, [decision("DEC-DEFER-01", "No final recommendation made.", [venueEvidence], "Required evidence is missing.", ["Do not infer approval or a complete comparison."])]);

const csvPath = path.join(outputDir, "vendor-comparison.csv");
const planPath = path.join(outputDir, "event-plan.md");
const icsPath = path.join(outputDir, "event-calendar.ics");
const commsPath = path.join(outputDir, "draft-communications.md");
const vendorRow = [
  optionId, JSON.stringify([]), event.planning_capacity, "", "TWD", "unverified", "unknown",
  JSON.stringify([venueEvidence, floorEvidence]),
  "Official capacity and slot rate are available; event-specific venue scope, total price, and availability are not.",
  "No quote ID or confirmed total cost; standard slot rate does not establish event cost.", "pending"
];
textWrite(csvPath, [csvLine(csvHeader), csvLine(vendorRow)].join("\r\n"));

const sourceBasis = input.sources.map(s => "- " + s.id + " (" + s.role + "): [" + s.url + "](" + s.url + ") — **" + s.status + "** — " + (s.observation || "No extract.")).join("\n");
const plan = [
  "# Fellowship Demo Day — event plan (blocked draft)",
  "",
  "**Run:** " + runId + " · **Business clock:** " + input.business_clock + " (" + input.timezone + ") · **Run state:** " + overallStatus,
  "",
  "**Actual source retrieval attempts:** " + input.retrieval_observed_at + "; source-level times and hashes are in snapshot 02.",
  "",
  "## Objective and basis",
  "",
  event.objective,
  "",
  "The interview sets a planning-capacity figure of " + event.planning_capacity + ", not confirmed attendance. Planning composition includes registered groups, forecast walk-ins, fellows, partners, staff, and speakers. Accessibility and dietary needs overlap those groups. The stakeholder reported no universal buffer policy and possible future intake changes, so this draft applies no buffer. The attendee signal source was unavailable, so current registrations and forecast remain unknown.",
  "",
  "The primary date is " + event.primary_date + "; " + event.fallback_date + " is only a discussed fallback. Operations owns date and venue approval. The business clock is intentionally frozen at the assignment time; actual retrieval times are recorded separately.",
  "",
  "## Sources captured",
  "",
  sourceBasis,
  "",
  "Readable extracts and their excerpt hashes are in deliverables/snapshots/evidence/source-extracts.json. The required official floor plan was retrieved and preserved at deliverables/snapshots/evidence/ticc-4f-floor-plan.pdf (page 1). Its map marks wheelchair areas, an accessible elevator, an accessible drinking fountain, accessible restrooms, AEDs, and emergency exits. This supports the presence and mapped location of features only. It does not establish a continuous accessible route, event-specific layout suitability, operational status, safety sufficiency, or documented responses to individual accessibility requests.",
  "",
  "The official TICC Plenary Hall page lists 3,122 fixed seats and a weekend rental rate of TWD 170,000 per listed slot. Those figures are public rate/capacity information, not a date availability confirmation, event quote, or total cost. Rental conditions include slot and purpose rules, equipment restrictions, technical coordination, safety briefing, and possible additional charges.",
  "",
  "## Programme and dependencies",
  "",
  "The stakeholder supplied these fixed inputs: readiness by 09:30; keynote 10:00–11:00; twelve fellow demos of ten minutes each, each followed by a separate three-minute changeover; and vendor teardown complete by 18:30. The accessibility walkthrough is planned for 25 September after venue confirmation. Venue confirmation, other calendar windows, setup duration, breaks, room access, and detailed sequencing are not verified because the calendar constraints sheet and event brief were unavailable. A non-overlapping programme cannot yet be validated.",
  "",
  "## Budget and options",
  "",
  "The overall planning ceiling is TWD 520,000. The stakeholder said original commitments start at zero, but the budget sheet is unavailable, so current commitments, category allocations, category approval limits, quote identities, quote scopes, vendor capacities, availability, and detailed charges are unknown. No category or total event cost is calculated.",
  "",
  "| Candidate | Supported facts | Feasibility | Unresolved |",
  "|---|---|---|---|",
  "| TICC Plenary Hall (" + optionId + ") | Public fixed capacity 3,122; public weekend rate TWD 170,000 per listed slot | Unverified | Date availability, required slot count, event quote, layout, access route, total cost, and calendar fit |",
  "",
  "No materially different vendor package or alternate venue could be compared from retrieved evidence. The CSV retains the one disclosed candidate, with unknown cost blank and no invented quote ID. A final recommendation is deferred.",
  "",
  "## Risks, unknowns, and owners",
  "",
  "- **Delivery owner:** restore access to the event brief and current venue coordination note.",
  "- **Operations:** provide/retrieve attendee signals and calendar constraints; confirm attendance basis, event windows, venue availability/slot needs, and venue approval.",
  "- **Relevant budget owners:** provide allocations, approval limits, and cost review decisions.",
  "- **Operations:** provide the vendor register with quote IDs, scope, capacity, conditions, dates, and availability.",
  "- **Operations and accessibility owner:** validate the actual route, layout, and response plan during the walkthrough.",
  "",
  "The plan remains blocked until required source records are available. All approvals remain pending. No booking, payment, invitation, or production calendar action has occurred.",
  "",
  "## Draft review requests",
  "",
  "Please restore the disclosed source access and confirm the open items above. Operations should review the plan, date, venue, and access constraints; budget owners should review their own category allocations and limits. These are requests for review, not approval decisions."
].join("\n");
textWrite(planPath, plan);
writeFileSync(icsPath, "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Quillhaven Academy//Event Planning Coordination//EN\r\nCALSCALE:GREGORIAN\r\nMETHOD:PUBLISH\r\nEND:VCALENDAR\r\n", "utf8");
const comms = [
  "# Draft communications",
  "",
  "## UNSENT DRAFT — source access and planning clarifications",
  "",
  "- **Intended audience:** Delivery owner, Operations, relevant category budget owners",
  "- **Purpose:** Request disclosed records needed to complete the blocked comparison and planning package.",
  "- **Conditions:** Send only after named owners verify source access and intended recipients. No attendee contact or medical details are included.",
  "- **Approval owner:** Operations",
  "",
  "Hello,",
  "",
  "The current planning draft is blocked because the event brief and venue coordination note, attendee signals, budget sheet, calendar constraints, and vendor register could not be retrieved from their disclosed routes. Please restore access or provide the current records through their intended access routes. Operations is asked to confirm the planning headcount basis, complete calendar windows, and venue availability/slot needs. Budget owners are asked to confirm category allocations, limits, and spending review requirements. Please preserve quote identities, scope, capacity, dates, and conditions.",
  "",
  "The official TICC page and 4F floor plan were retrieved. The published slot rate is not a quote or event total; the map does not establish event-specific route suitability. No recommendation, booking, payment, invitation, or calendar publication is being made.",
  "",
  "Thank you."
].join("\n");
textWrite(commsPath, comms);

const writtenArtifacts = [csvPath, planPath, icsPath, commsPath];
const artifactNames = ["vendor-comparison", "event-plan", "event-calendar", "draft-communications"];
const artifactIds = ["DRAFT-CSV", "DRAFT-PLAN", "DRAFT-ICS", "DRAFT-COMMS"];
const draftRefs = writtenArtifacts.map((p, i) => artifactRecord(artifactIds[i], p));
currentStage = stageNames[7];
writeSnapshot(8, stageNames[7], "partial", ["DEC-DEFER-01", "APR-OPS-01", "APR-BUDGET-01"], ["DRAFT-CSV", "DRAFT-PLAN", "DRAFT-ICS", "DRAFT-COMMS"], {
  artifact_drafts: draftRefs,
  affected_dependencies: [rec("DEP-SOURCES", "Required source gaps limit comparison, cost calculations, schedule validation, and recommendation.", [sourceEvidence.get("SRC-EVENT-BRIEF"), sourceEvidence.get("SRC-ATTENDEE-SIGNALS"), sourceEvidence.get("SRC-BUDGET"), sourceEvidence.get("SRC-CALENDAR-CONSTRAINTS"), sourceEvidence.get("SRC-VENDOR-REGISTER")])],
  unresolved_items: unknownRecords,
  calendar_deferral: "No event time is supportable; valid empty VCALENDAR emitted."
}, unknownRecords);

const validationChecks = [];
const check = (id, passed, summary) => validationChecks.push(rec(id, summary, [], null, passed ? "passed" : "failed"));
const csvText = readFileSync(csvPath, "utf8");
check("VAL-CSV-HEADER", csvText.startsWith(csvHeader.join(",")), "CSV header matches required column names and order.");
check("VAL-CSV-UNKNOWN-COST", csvText.includes(",245,,TWD,unverified,"), "Unknown TWD cost remains blank.");
const icsText = readFileSync(icsPath, "utf8");
check("VAL-ICS-EMPTY", icsText.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n") && icsText.includes("METHOD:PUBLISH") && icsText.endsWith("END:VCALENDAR\r\n"), "Empty VCALENDAR has the required envelope, version, draft method, and CRLF endings.");
check("VAL-COMMS-LABEL", comms.includes("UNSENT DRAFT") && comms.includes("Approval owner"), "Communications are labeled unsent and identify approval owner.");
check("VAL-FLOOR-EVIDENCE", Boolean(floor?.local_reference && existsSync(path.resolve(root, floor.local_reference))), "Official floor-plan bytes are present at the referenced evidence path.");
check("VAL-NO-PII", !extracts.some(e => /medical|@|phone|contact detail/i.test(e.excerpt || "")), "No attendee contact or medical details appear in preserved extracts.");
check("VAL-HISTORY", !supersedes || existsSync(path.join(outputDir, "history", supersedes)), "Prior run history is retained when a different current run existed.");
const rows = readFileSync(csvPath, "utf8").replaceAll("\r\n", "\n").trimEnd().split("\n");
check("VAL-CROSS-ARTIFACT", readFileSync(planPath, "utf8").includes(runId) && readFileSync(planPath, "utf8").includes(optionId) && rows[1].startsWith(optionId + ",") && readFileSync(commsPath, "utf8").includes("UNSENT DRAFT"), "Run ID, disclosed venue candidate, and draft label agree across outputs.");
const stage8BeforePublish = JSON.parse(readFileSync(path.join(snapshotDir, stageFiles[7]), "utf8"));
check("VAL-STAGE-08-HASHES", stage8BeforePublish.state.artifact_drafts.every(a => existsSync(path.resolve(root, a.path)) && fileSha(path.resolve(root, a.path)) === a.sha256), "Stage 08 draft hashes match the exact written artifacts.");
check("VAL-FINAL-ARTIFACT-HASHES", writtenArtifacts.every(p => existsSync(p) && fileSha(p).startsWith("sha256:")), "All final artifacts have readable SHA-256 hashes after writing.");
for (const value of [vendorRow[1], vendorRow[7]]) JSON.parse(value);
check("VAL-CSV-LISTS", true, "CSV list fields contain valid JSON arrays.");
const priorProduced = new Set();
let recordLinksValid = true;
for (let i = 0; i < 8; i++) {
  const stageData = JSON.parse(readFileSync(path.join(snapshotDir, stageFiles[i]), "utf8"));
  if (stageData.consumed_record_ids.some(id => !priorProduced.has(id))) recordLinksValid = false;
  stageData.produced_record_ids.forEach(id => priorProduced.add(id));
}
check("VAL-RECORD-LINKAGE", recordLinksValid, "Each stage 02-08 consumed record is produced by an earlier stage.");
const knownEvidenceIds = new Set(sources.flatMap(s => s.evidence_ids));
function collectEvidenceRefs(value, refs = []) {
  if (Array.isArray(value)) value.forEach(v => collectEvidenceRefs(v, refs));
  else if (value && typeof value === "object") {
    if (Array.isArray(value.evidence_ids)) refs.push(...value.evidence_ids);
    Object.values(value).forEach(v => collectEvidenceRefs(v, refs));
  }
  return refs;
}
const evidenceRefsValid = stageFiles.slice(0, 8).every(name => {
  const d = JSON.parse(readFileSync(path.join(snapshotDir, name), "utf8"));
  return collectEvidenceRefs(d).every(id => knownEvidenceIds.has(id));
});
check("VAL-EVIDENCE-REFS", evidenceRefsValid, "Evidence references through stage 08 resolve to captured source records.");
const failed = validationChecks.some(v => v.rationale === "failed");
currentStage = stageNames[8];
writeSnapshot(9, stageNames[8], failed ? "failed" : "blocked", ["DRAFT-CSV", "DRAFT-PLAN", "DRAFT-ICS", "DRAFT-COMMS"], ["PUB-VALIDATION-01"], {
  artifacts: writtenArtifacts.map((p, i) => artifactRecord(artifactIds[i], p)),
  validation_checks: validationChecks,
  publication_status: failed ? "failed" : "blocked",
  run_status: failed ? "failed" : overallStatus,
  validation_record: rec("PUB-VALIDATION-01", "Final artifacts were written, hashed, and checked; publication remains blocked pending source recovery.", [], null, failed ? "One or more checks failed." : "All format and linkage checks passed; planning evidence remains blocked.")
}, unknownRecords);
const failurePath = path.join(outputDir, "failure.json");
if (existsSync(failurePath)) unlinkSync(failurePath);

function validateRecord(record, label) {
  requireValue(record && typeof record.id === "string" && record.id.length > 0, label + ": id missing");
  requireValue(typeof record.summary === "string" && record.summary.length > 0, label + ": summary missing");
  requireValue(Array.isArray(record.evidence_ids) && record.evidence_ids.every(x => typeof x === "string" && x.length > 0) && new Set(record.evidence_ids).size === record.evidence_ids.length, label + ": evidence_ids invalid");
}
function validateArtifact(record, label) {
  requireValue(record && typeof record.id === "string" && record.id.length > 0, label + ": id missing");
  requireValue(typeof record.path === "string" && record.path.length > 0, label + ": path missing");
  requireValue(/^sha256:[0-9a-f]{64}$/.test(record.sha256), label + ": sha256 invalid");
  requireValue(["valid", "invalid", "not-produced"].includes(record.validation_status), label + ": validation_status invalid");
}
function validateRecordList(items, label) {
  requireValue(Array.isArray(items), label + ": array missing");
  items.forEach((r, i) => validateRecord(r, label + "[" + i + "]"));
}
function validateSnapshotFile(p, index) {
  const d = JSON.parse(readFileSync(p, "utf8"));
  requireValue(d.schema_version === schema.properties.schema_version.const, p + ": schema_version mismatch");
  requireValue(d.sequence === index + 1 && d.stage === stageNames[index], p + ": wrong stage/sequence");
  requireValue(d.run_id === runId && new Set(snapshotIds).has(d.snapshot_id), p + ": invalid run or snapshot ID");
  requireValue(Array.isArray(d.consumed_record_ids) && Array.isArray(d.produced_record_ids) && Array.isArray(d.unresolved) && Array.isArray(d.decisions), p + ": record arrays missing");
  requireValue(["complete", "partial", "blocked", "failed"].includes(d.status), p + ": status invalid");
  requireValue(d.consumed_record_ids.every(x => typeof x === "string" && x.length) && new Set(d.consumed_record_ids).size === d.consumed_record_ids.length, p + ": consumed IDs invalid");
  requireValue(d.produced_record_ids.every(x => typeof x === "string" && x.length) && new Set(d.produced_record_ids).size === d.produced_record_ids.length, p + ": produced IDs invalid");
  requireValue(typeof d.created_at === "string" && !Number.isNaN(Date.parse(d.created_at)), p + ": created_at invalid");
  d.unresolved.forEach((r, i) => validateRecord(r, p + ".unresolved[" + i + "]"));
  d.decisions.forEach((r, i) => {
    validateRecord(r, p + ".decisions[" + i + "]");
    requireValue(typeof r.rationale === "string" && r.rationale.length > 0 && Array.isArray(r.tradeoffs) && r.tradeoffs.length > 0 && r.tradeoffs.every(x => typeof x === "string" && x.length > 0), p + ": decision rationale/tradeoffs invalid");
  });
  if (index === 0) requireValue(d.predecessor === null && d.consumed_record_ids.length === 0, p + ": stage 1 predecessor/consumption invalid");
  else {
    const previousPath = path.join(snapshotDir, stageFiles[index - 1]);
    requireValue(d.predecessor && typeof d.predecessor.snapshot_id === "string" && typeof d.predecessor.path === "string" && /^sha256:[0-9a-f]{64}$/.test(d.predecessor.sha256), p + ": predecessor shape invalid");
    requireValue(d.predecessor.snapshot_id === snapshotIds[index - 1] && d.predecessor.sha256 === fileSha(previousPath), p + ": predecessor hash mismatch");
    requireValue(d.consumed_record_ids.length > 0, p + ": later stages must consume records");
  }
  requireValue(d.state && typeof d.state === "object", p + ": state missing");
  const schemaErrors = validateSchema(schema, d);
  requireValue(schemaErrors.length === 0, p + ": supplied snapshot schema validation failed: " + schemaErrors.slice(0, 8).join(" | "));
  return d;
}
const parsed = stageFiles.map((f, i) => validateSnapshotFile(path.join(snapshotDir, f), i));
requireValue(new Set(parsed.map(s => s.snapshot_id)).size === 9, "Snapshot IDs are not unique.");
requireValue(parsed.every(s => s.run_id === runId), "Snapshot run IDs differ.");
const allProduced = new Set();
parsed.forEach((s, i) => {
  requireValue(s.consumed_record_ids.every(id => allProduced.has(id)), "Stage " + (i + 1) + " consumes a record that no earlier stage produced.");
  s.produced_record_ids.forEach(id => allProduced.add(id));
});
const allEvidence = new Set(parsed[1].state.sources.flatMap(s => s.evidence_ids));
requireValue(parsed.every(s => collectEvidenceRefs(s).every(id => allEvidence.has(id))), "A snapshot contains an unresolved evidence reference.");
const stateKeys = [
  ["objective", "decision_deadline", "owners", "approval_gates"], ["sources"],
  ["hard_constraints", "preferences", "assumptions", "unknowns", "conflicts"],
  ["headcount_basis", "schedule_dependencies", "budget_baseline", "accessibility_baseline"],
  ["options", "rejected_early"], ["option_results", "unresolved_conditions"],
  ["recommendation", "tradeoffs", "learner_decisions", "approval_requirements"],
  ["artifact_drafts", "affected_dependencies", "unresolved_items"],
  ["artifacts", "validation_checks", "publication_status"]
];
parsed.forEach((s, i) => stateKeys[i].forEach(k => requireValue(Object.hasOwn(s.state, k), stageFiles[i] + " missing schema state key " + k)));
requireValue(parsed.slice(1).every((s, i) => s.predecessor.path === "deliverables/snapshots/" + stageFiles[i]), "Predecessor path sequence mismatch.");
requireValue(typeof parsed[0].state.objective === "string" && parsed[0].state.objective.length > 0 && !Number.isNaN(Date.parse(parsed[0].state.decision_deadline)), "Stage 1 objective/deadline invalid.");
requireValue(Array.isArray(parsed[0].state.owners) && parsed[0].state.owners.length > 0 && Array.isArray(parsed[0].state.approval_gates) && parsed[0].state.approval_gates.length > 0, "Stage 1 owners/approval gates invalid.");
const retrievalStates = ["retrieved", "unavailable", "invalid", "unverified", "stale"];
const sourceRoles = ["event-brief", "attendee-signals", "budget", "vendor-record", "venue-page", "floor-plan-or-image", "calendar", "video", "other"];
parsed[1].state.sources.forEach((s, i) => {
  validateRecord(s, "stage 2 source[" + i + "]");
  requireValue(sourceRoles.includes(s.source_role) && retrievalStates.includes(s.retrieval_status), "Stage 2 source role/status invalid.");
  requireValue(typeof s.locator === "string" && s.locator.length > 0 && !Number.isNaN(Date.parse(s.retrieved_at)), "Stage 2 source locator/time invalid.");
  requireValue(typeof s.content_type === "string" && s.content_type.length > 0 && (s.version_metadata === null || typeof s.version_metadata === "object"), "Stage 2 source metadata invalid.");
  requireValue(s.content_hash === null || /^sha256:[0-9a-f]{64}$/.test(s.content_hash), "Stage 2 source content hash invalid.");
  requireValue(s.local_reference === null || typeof s.local_reference === "string", "Stage 2 source local reference invalid.");
  requireValue(Array.isArray(s.observations), "Stage 2 source observations missing.");
  s.observations.forEach(o => requireValue(typeof o.id === "string" && typeof o.summary === "string" && ["page-region", "timestamp", "section", "cell-range", "other"].includes(o.locator?.kind) && typeof o.locator?.value === "string" && o.locator.value.length > 0, "Stage 2 observation invalid."));
});
parsed[8].state.artifacts.forEach(a => requireValue(fileSha(path.resolve(root, a.path)) === a.sha256, "Stage 09 artifact hash does not match current file: " + a.path));
for (const [index, names] of [
  [2, ["hard_constraints", "preferences", "assumptions", "unknowns", "conflicts"]],
  [3, ["headcount_basis", "schedule_dependencies", "budget_baseline", "accessibility_baseline"]],
  [4, ["options", "rejected_early"]],
  [5, ["option_results", "unresolved_conditions"]],
  [6, ["tradeoffs", "learner_decisions", "approval_requirements"]],
  [7, ["affected_dependencies", "unresolved_items"]],
  [8, ["validation_checks"]]
]) for (const name of names) validateRecordList(parsed[index].state[name], "stage " + (index + 1) + " " + name);
parsed[5].state.option_results.forEach(o => requireValue(["feasible", "infeasible", "conditional", "unverified"].includes(o.feasibility), "Option feasibility invalid."));
parsed[6].state.learner_decisions.forEach(d => requireValue(typeof d.rationale === "string" && d.rationale.length > 0 && Array.isArray(d.tradeoffs) && d.tradeoffs.length > 0, "Learner decision invalid."));
parsed[6].state.approval_requirements.forEach(a => requireValue(["pending", "approved", "rejected", "not-required"].includes(a.status), "Approval state invalid."));
parsed[7].state.artifact_drafts.forEach(a => validateArtifact(a, "Draft artifact"));
parsed[8].state.artifacts.forEach(a => validateArtifact(a, "Final artifact"));
requireValue(["validated", "blocked", "failed"].includes(parsed[8].state.publication_status), "Publication status invalid.");
console.log(JSON.stringify({
  run_id: runId, run_status: overallStatus, created_at: createdAt, sources: sources.length, snapshots: 9,
  artifacts: writtenArtifacts.map(rel), floor_plan_sha256: floor?.local_reference && existsSync(path.resolve(root, floor.local_reference)) ? fileSha(path.resolve(root, floor.local_reference)) : null,
  schema_checks: "passed (supplied JSON Schema and workflow invariants)", output_validation: validationChecks
}, null, 2));
