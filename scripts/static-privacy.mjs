const privateData = [
  /context-build-only-secret-marker|OPENROUTER_API_KEY|BETTER_AUTH_SECRET|DATABASE_URL/,
  /\bsk-(?:or-v1-|proj-)?[a-zA-Z0-9_-]{20,}|\bgh[pousr]_[a-zA-Z0-9]{30,}/,
  /-----BEGIN [\w ]*PRIVATE KEY-----|postgres(?:ql)?:\/\/[^\s/]+@/i,
  /sourceMappingURL=data:|\/Users\/[^/]+\/|\/home\/runner\/work\/|\/private\/tmp\//,
];

export function containsPrivateData(contents) {
  const text = contents.toString("utf8");
  return privateData.some((rule) => rule.test(text));
}
