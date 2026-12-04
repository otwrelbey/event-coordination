// Strict CSV reader for stakeholder-mapped structured sources. Extra columns are retained.
export function parseCsv(text, delimiter = ",") {
  if (typeof text !== "string" || text.length === 0) throw new Error("CSV source is empty.");
  if (delimiter.length !== 1) throw new Error("Delimiter must be one character.");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === delimiter) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(cell => cell.length > 0)) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (quoted) throw new Error("CSV has an unterminated quoted field.");
  row.push(field);
  if (row.some(cell => cell.length > 0)) rows.push(row);
  if (rows.length < 1) throw new Error("CSV has no header.");
  const headers = rows[0].map(x => x.trim());
  if (headers.some(x => !x)) throw new Error("CSV contains an empty header; field meaning is ambiguous.");
  if (new Set(headers).size !== headers.length) throw new Error("CSV contains duplicate headers.");
  const records = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].length !== headers.length) throw new Error("CSV row " + (i + 1) + " has " + rows[i].length + " fields; expected " + headers.length + ".");
    records.push(Object.fromEntries(headers.map((h, n) => [h, rows[i][n]])));
  }
  return { headers, records };
}

// fieldMap maps canonical names to exact source headers; no renamed field is guessed.
export function mapCsv(text, { fieldMap, required = [], identity, rules = {}, delimiter = "," }) {
  if (!fieldMap || typeof fieldMap !== "object" || Array.isArray(fieldMap)) throw new Error("An explicit fieldMap is required.");
  const { headers, records } = parseCsv(text, delimiter);
  const problems = [];
  const canonicalNames = [...new Set([...required, identity, ...Object.keys(rules)].filter(Boolean))];
  for (const name of canonicalNames) {
    const sourceHeader = fieldMap[name];
    if (typeof sourceHeader !== "string" || !sourceHeader) problems.push({ field: name, error: "No stakeholder-confirmed field mapping." });
    else if (!headers.includes(sourceHeader)) problems.push({ field: name, error: "Required mapped source field is absent: " + sourceHeader });
  }
  if (problems.length) return { ok: false, headers, records: [], errors: problems };
  const seen = new Set();
  const mapped = [];
  records.forEach((raw, rowIndex) => {
    const values = {};
    for (const [logicalName, sourceHeader] of Object.entries(fieldMap)) {
      if (headers.includes(sourceHeader)) values[logicalName] = raw[sourceHeader];
    }
    const rowProblems = [];
    for (const name of required) {
      if (!String(values[name] ?? "").trim()) rowProblems.push({ field: name, error: "Required value is blank." });
    }
    if (identity) {
      const key = String(values[identity] ?? "").trim();
      if (!key) rowProblems.push({ field: identity, error: "Stable identity is blank." });
      else if (seen.has(key)) rowProblems.push({ field: identity, error: "Duplicate stable identity: " + key });
      else seen.add(key);
    }
    for (const [name, rule] of Object.entries(rules)) {
      const value = String(values[name] ?? "").trim();
      if (!value && rule.required) rowProblems.push({ field: name, error: "Required value is blank." });
      else if (!value) continue;
      else if (rule.type === "integer" && !/^-?\d+$/.test(value)) rowProblems.push({ field: name, error: "Expected integer." });
      else if (rule.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) rowProblems.push({ field: name, error: "Expected YYYY-MM-DD date." });
      else if (rule.type === "enum" && (!Array.isArray(rule.values) || !rule.values.includes(value))) rowProblems.push({ field: name, error: "Value is outside the disclosed allowed set." });
      else if (rule.type === "text" && typeof values[name] !== "string") rowProblems.push({ field: name, error: "Expected text." });
    }
    if (rowProblems.length) problems.push({ row: rowIndex + 2, issues: rowProblems });
    mapped.push({ row_id: rowIndex + 2, values, raw });
  });
  return { ok: problems.length === 0, headers, records: problems.length ? [] : mapped, errors: problems };
}
