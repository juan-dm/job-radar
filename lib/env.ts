/** Reads a variable from the environment; stops with its name (never its value) if it's missing. */
export function requireEnv(name: string): string {
  // trim(): tolerates "KEY= value" with a space after the equals sign.
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing or empty (set it in .env.local, or in Vercel's project settings)`);
  return value;
}
