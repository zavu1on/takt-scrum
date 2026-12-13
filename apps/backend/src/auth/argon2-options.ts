/** Argon2id with the OWASP minimum parameters. `algorithm: 2` is Argon2id. */
export const ARGON2_OPTIONS = {
  algorithm: 2,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;
