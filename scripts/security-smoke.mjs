import assert from "node:assert/strict";

const baseUrl = process.env.SECURITY_CHECK_URL ?? "http://localhost:3000";

const dashboard = await fetch(`${baseUrl}/dashboard`, { redirect: "manual" });
assert.equal(dashboard.status, 307, "Protected pages must redirect unauthenticated users");
assert.match(dashboard.headers.get("location") ?? "", /^\/login\?callbackUrl=/);

const protectedApi = await fetch(`${baseUrl}/api/dashboard`);
assert.equal(protectedApi.status, 401, "Protected APIs must reject unauthenticated users");

const securityAccount = await fetch(`${baseUrl}/api/security/account`);
assert.equal(securityAccount.status, 401, "Security settings must reject unauthenticated users");

const session = await fetch(`${baseUrl}/api/auth/session`);
assert.equal(session.status, 200);
assert.equal(await session.text(), "null", "Unauthenticated Auth.js session must be null");

const csrf = await fetch(`${baseUrl}/api/auth/csrf`);
assert.equal(csrf.status, 200);
assert.ok((await csrf.json()).csrfToken, "Auth.js must issue a CSRF token");

const crossSite = await fetch(`${baseUrl}/api/auth/signup`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: "https://security-test.invalid", "sec-fetch-site": "cross-site" },
  body: "{}",
});
assert.equal(crossSite.status, 403, "Cross-site mutations must be blocked");

const badVerification = await fetch(`${baseUrl}/api/auth/email/verify`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ token: "x".repeat(48) }),
});
assert.equal(badVerification.status, 400, "Invalid verification tokens must fail closed");

const login = await fetch(`${baseUrl}/login`);
for (const header of ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options", "permissions-policy"]) {
  assert.ok(login.headers.get(header), `Missing security header: ${header}`);
}
assert.equal(login.headers.get("x-powered-by"), null, "Framework disclosure header must be disabled");

console.log("Security smoke checks passed");
