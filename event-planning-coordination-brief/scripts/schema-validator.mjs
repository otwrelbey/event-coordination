// Small dependency-free validator for the JSON Schema keywords used by snapshot.schema.json.
export function validateSchema(rootSchema, value) {
  const issues = [];
  const resolveRef = (ref) => {
    if (!ref.startsWith("#/")) throw new Error("Only local JSON Schema references are supported: " + ref);
    return ref.slice(2).split("/").map(x => x.replaceAll("~1", "/").replaceAll("~0", "~")).reduce((obj, key) => obj?.[key], rootSchema);
  };
  const typeMatches = (v, expected) => {
    const types = Array.isArray(expected) ? expected : [expected];
    return types.some(t => ({
      object: v !== null && typeof v === "object" && !Array.isArray(v),
      array: Array.isArray(v),
      string: typeof v === "string",
      integer: Number.isInteger(v),
      number: typeof v === "number" && Number.isFinite(v),
      boolean: typeof v === "boolean",
      null: v === null
    })[t] === true);
  };
  function visit(schema, current, location) {
    if (!schema || typeof schema !== "object") return;
    if (schema.$ref) visit(resolveRef(schema.$ref), current, location);
    if (schema.allOf) schema.allOf.forEach(s => visit(s, current, location));
    if (schema.anyOf && !schema.anyOf.some(s => matches(s, current))) issues.push(location + " does not match any allowed schema.");
    if (schema.oneOf && schema.oneOf.filter(s => matches(s, current)).length !== 1) issues.push(location + " must match exactly one allowed schema.");
    if (schema.if && matches(schema.if, current) && schema.then) visit(schema.then, current, location);
    if (schema.type && !typeMatches(current, schema.type)) {
      issues.push(location + " has the wrong type; expected " + (Array.isArray(schema.type) ? schema.type.join("|") : schema.type) + ".");
      return;
    }
    if (Object.hasOwn(schema, "const") && current !== schema.const) issues.push(location + " does not equal its required constant.");
    if (schema.enum && !schema.enum.includes(current)) issues.push(location + " is outside the allowed enum.");
    if (typeof current === "string") {
      if (schema.minLength && current.length < schema.minLength) issues.push(location + " is shorter than minLength.");
      if (schema.pattern && !(new RegExp(schema.pattern)).test(current)) issues.push(location + " does not match the required pattern.");
      if (schema.format === "date-time" && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(current) || Number.isNaN(Date.parse(current)))) issues.push(location + " is not a valid date-time.");
    }
    if (typeof current === "number") {
      if (schema.minimum !== undefined && current < schema.minimum) issues.push(location + " is below minimum.");
      if (schema.maximum !== undefined && current > schema.maximum) issues.push(location + " is above maximum.");
    }
    if (Array.isArray(current)) {
      if (schema.minItems !== undefined && current.length < schema.minItems) issues.push(location + " has fewer than minItems.");
      if (schema.maxItems !== undefined && current.length > schema.maxItems) issues.push(location + " has more than maxItems.");
      if (schema.uniqueItems && new Set(current.map(x => JSON.stringify(x))).size !== current.length) issues.push(location + " contains duplicate items.");
      if (schema.items) current.forEach((item, i) => visit(schema.items, item, location + "[" + i + "]"));
    }
    if (current !== null && typeof current === "object" && !Array.isArray(current)) {
      for (const key of schema.required || []) if (!Object.hasOwn(current, key)) issues.push(location + " is missing required property " + key + ".");
      for (const [key, child] of Object.entries(schema.properties || {})) {
        if (Object.hasOwn(current, key)) visit(child, current[key], location + "." + key);
      }
      if (schema.additionalProperties === false) {
        const allowed = new Set(Object.keys(schema.properties || {}));
        for (const key of Object.keys(current)) if (!allowed.has(key)) issues.push(location + " has disallowed property " + key + ".");
      }
    }
  }
  function matches(schema, current) {
    const start = issues.length;
    visit(schema, current, "$test");
    const valid = issues.length === start;
    issues.length = start;
    return valid;
  }
  visit(rootSchema, value, "$");
  return issues;
}
