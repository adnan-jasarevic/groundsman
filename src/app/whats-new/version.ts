/** A released version number such as 0.12.0, and nothing around it. */
export function isVersion(value: string | null): value is string {
  return value !== null && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value);
}

/** Above 0 when a is newer than b, below 0 when it is older. */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
