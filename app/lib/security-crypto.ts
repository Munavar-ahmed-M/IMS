import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

function secretKey(purpose: string) {
  const material = process.env.MFA_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (!material) throw new Error("AUTH_SECRET or MFA_ENCRYPTION_KEY is required");
  return createHash("sha256").update(`${purpose}:${material}`).digest();
}

export function encryptSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey("mfa-encryption"), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecret(value: string) {
  const [version, iv, tag, ciphertext] = value.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("Invalid encrypted secret");
  const decipher = createDecipheriv("aes-256-gcm", secretKey("mfa-encryption"), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function hashRecoveryCode(value: string) {
  return createHmac("sha256", secretKey("mfa-recovery")).update(value.trim().toUpperCase()).digest("hex");
}

export function generateRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const value = randomBytes(8).toString("hex").toUpperCase();
    return `${value.slice(0, 4)}-${value.slice(4, 8)}-${value.slice(8, 12)}-${value.slice(12)}`;
  });
}
