const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function redact(value: unknown): unknown {
  if (typeof value === "string") return value.replace(EMAIL, "[redacted-email]");
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, redact(entry)]));
  }
  return value;
}

export function log(
  level: "info" | "warn" | "error",
  event: string,
  fields?: Record<string, unknown>,
) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(fields ? { fields: redact(fields) } : {}),
  });
  console[level](line);
}
