// Shared check for cron-only Edge Functions (ghost-tick, reset-demo).
//
// private.invoke_edge_function sends the shared secret in the `x-cron-secret` header; it must equal
// env CRON_SECRET. Both values are SHA-256 hashed first so the comparison is constant-time and
// independent of their lengths. A missing or empty CRON_SECRET rejects every request.
async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
}

export async function isCronRequest(req: Request): Promise<boolean> {
  const expected = Deno.env.get('CRON_SECRET')
  const given = req.headers.get('x-cron-secret')
  if (!expected || given === null) return false
  const [a, b] = await Promise.all([sha256(expected), sha256(given)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}
