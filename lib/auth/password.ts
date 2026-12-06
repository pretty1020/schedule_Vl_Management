import { hash, verify, type Algorithm } from "@node-rs/argon2";

// 2 is Argon2id. The package exposes it as an ambient const enum, which this
// project cannot reference while isolatedModules is enabled.
const OPTIONS = {
  algorithm: 2 as Algorithm,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return verify(passwordHash, password);
}
