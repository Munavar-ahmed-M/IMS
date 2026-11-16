import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "webauthn-server";

export { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse };

export function webAuthnConfig() {
  const origin = (process.env.WEBAUTHN_ORIGIN || process.env.APP_URL || process.env.AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
  const url = new URL(origin);
  return {
    origin,
    rpID: process.env.WEBAUTHN_RP_ID || url.hostname,
    rpName: process.env.WEBAUTHN_RP_NAME || "Apex Inventory",
  };
}
