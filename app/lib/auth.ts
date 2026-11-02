import jwt from "jsonwebtoken";
import { cookies } from "headers"; // Next.js headers

const JWT_SECRET = process.env.JWT_SECRET || "apex-inventory-super-secret-key";

export interface AuthPayload {
  userId: string;
  businessId: string;
  role: string;
  email: string;
  name: string;
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

export function verifyToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthPayload;
  } catch (err) {
    return null;
  }
}

// Convert BigInt safely for JSON / Token payloads
export function serializeBigInt<T>(obj: T): T {
  return JSON.parse(
    JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
  );
}
