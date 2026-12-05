export class DuplicateJsonPropertyError extends SyntaxError {
  constructor() {
    super("JSON contains a duplicate object property.");
    this.name = "DuplicateJsonPropertyError";
  }
}

export function parseUniqueJson(text: string): unknown {
  // Consume whole strings so structural characters inside values cannot affect
  // the stack. The native parser remains responsible for JSON syntax and values.
  const tokens = /"(?:[^"\\]|\\[\s\S])*"(\s*:)?|[{}[\]]/g;
  const scopes: Array<Set<string> | null> = [];
  for (const token of text.matchAll(tokens)) {
    const [value, propertySuffix] = token;
    if (value === "{") scopes.push(new Set());
    else if (value === "[") scopes.push(null);
    else if (value === "}" || value === "]") scopes.pop();
    else if (propertySuffix) {
      const properties = scopes.at(-1);
      if (!properties) continue;
      const key = JSON.parse(value.slice(0, -propertySuffix.length)) as string;
      if (properties.has(key)) throw new DuplicateJsonPropertyError();
      properties.add(key);
    }
  }
  return JSON.parse(text) as unknown;
}
