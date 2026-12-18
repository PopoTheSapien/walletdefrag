const g = globalThis as unknown as { crypto?: { randomUUID?: () => string } };

export function newId(): string {
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
