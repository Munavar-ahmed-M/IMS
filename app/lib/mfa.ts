import { verify as verifyTotp } from "otplib";
import { prisma } from "@/app/lib/prisma";
import { decryptSecret, hashRecoveryCode } from "@/app/lib/security-crypto";

export async function verifyMfaCode(user: { id: bigint; mfaSecretEncrypted: string | null; mfaRecoveryCodes: unknown }, token: string, consumeRecovery = true) {
  if (!user.mfaSecretEncrypted) return false;
  if (/^\d{6}$/.test(token)) {
    const result = await verifyTotp({ secret: decryptSecret(user.mfaSecretEncrypted), token });
    if (result.valid) return true;
  }
  const recoveryHash = hashRecoveryCode(token);
  const codes = Array.isArray(user.mfaRecoveryCodes) ? user.mfaRecoveryCodes.filter((value): value is string => typeof value === "string") : [];
  if (!codes.includes(recoveryHash)) return false;
  if (consumeRecovery) await prisma.user.update({ where: { id: user.id }, data: { mfaRecoveryCodes: codes.filter((code) => code !== recoveryHash) } });
  return true;
}
