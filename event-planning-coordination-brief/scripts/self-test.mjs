// Synthetic fixtures only. These checks are not exercise evidence or deliverable inputs.
import assert from "node:assert/strict";
import { mapCsv, parseCsv } from "./table-reader.mjs";

const mapping = { id: "Quote ID", amount: "Cost TWD", date: "Service Date" };
const required = ["id", "amount", "date"];
const rules = { amount: { type: "integer", required: true }, date: { type: "date", required: true } };

const reorderedWithExtra = "Extra,Service Date,Cost TWD,Quote ID\r\nignored,2026-10-17,12345,Q-1\r\n";
const ok = mapCsv(reorderedWithExtra, { fieldMap: mapping, required, identity: "id", rules });
assert.equal(ok.ok, true);
assert.equal(ok.records[0].values.amount, "12345");
assert.equal(ok.records[0].raw.Extra, "ignored");

const duplicate = mapCsv("Quote ID,Cost TWD,Service Date\nQ-1,100,2026-10-17\nQ-1,200,2026-10-18\n", { fieldMap: mapping, required, identity: "id", rules });
assert.equal(duplicate.ok, false);
assert.match(duplicate.errors[0].issues[0].error, /Duplicate stable identity/);

const missingColumn = mapCsv("Quote ID,Cost TWD\nQ-1,100\n", { fieldMap: mapping, required, identity: "id", rules });
assert.equal(missingColumn.ok, false);
assert.match(missingColumn.errors[0].error, /absent/);

const noGuessedRename = mapCsv("Quote ID,Cost\nQ-1,100\n", { fieldMap: mapping, required, identity: "id", rules });
assert.equal(noGuessedRename.ok, false);

assert.throws(() => parseCsv("ID,ID\n1,2\n"), /duplicate headers/);
assert.throws(() => parseCsv('ID,Name\n1,"unfinished\n'), /unterminated/);
assert.equal(mapCsv("ID,Cost\n1,not-a-number\n", { fieldMap: { id: "ID", amount: "Cost" }, required: ["id", "amount"], identity: "id", rules: { amount: { type: "integer", required: true } } }).ok, false);
console.log("Synthetic table-reader checks passed (7 cases; fixtures excluded from exercise evidence).");
