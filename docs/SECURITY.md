# IMS Security Architecture

Last reviewed: 12 November 2026

## Authentication design

IMS uses Auth.js (`next-auth` v5) with password and one-time passkey-grant Credentials providers. Auth.js owns the encrypted, HTTP-only session cookie, CSRF protection for authentication actions, cookie rotation, and sign-out. Sessions expire after eight hours and are refreshed at most every thirty minutes.

Every protected API request also reloads the user from PostgreSQL. A session is accepted only when:

- the signed Auth.js session is valid;
- the user still exists and is active;
- the user belongs to the business stored in the session;
- the current database `sessionVersion` matches the session claim.

This second check means disabling an account or incrementing `sessionVersion` invalidates access even if the browser still has an otherwise valid cookie.

## Security gaps remediated

1. Removed the custom JWT implementation and its hard-coded fallback secret.
2. Removed duplicate `/api/auth/login`, `/signin`, `/logout`, and public `/testing` handlers.
3. Added one Auth.js handler at `/api/auth/[...nextauth]`.
4. Added protected-page redirects through the Next.js 16 `proxy.ts` boundary.
5. Added database-backed authorization checks at the API/data boundary; the proxy is not the only defense.
6. Added persistent hashed login throttles: five failed attempts per email and thirty per IP in fifteen minutes, followed by a thirty-minute block.
7. Added a constant-cost dummy bcrypt comparison for unknown accounts to reduce email-enumeration timing leaks.
8. Upgraded successful legacy password hashes to bcrypt cost 12 automatically.
9. Added strict signup validation and a 12–72 character complexity policy.
10. Stopped authentication responses from serializing database user objects or password hashes.
11. Added role-based access control and immutable audit events for login success, failure, lockout, logout, and authorization denial.
12. Added same-origin mutation checks, cross-site request blocking, and a 1 MB API request limit.
13. Added CSP, HSTS, anti-framing, MIME-sniffing protection, referrer policy, browser permissions policy, and cross-origin isolation headers.
14. Added safe relative-only post-login redirects to prevent open redirects.
15. Added case-insensitive email lookup and normalization to prevent case-based login and duplicate-account issues.
16. Added mandatory email verification for new accounts. Existing accounts are marked verified by the migration.
17. Added single-use, hashed verification and password-reset tokens with 24-hour and 30-minute expirations.
18. Added TOTP MFA with AES-256-GCM encrypted secrets and one-time, HMAC-hashed recovery codes.
19. Added WebAuthn passkey registration and sign-in with required user verification, challenge expiration, signature-counter updates, and one-time session grants.
20. Added a centralized security-event stream with severity, category, actor, hashed IP address, and optional signed webhook delivery.
21. Added targeted persistent limits for verification, reset, passkey, signup, and password-sign-in endpoints.

## Role matrix

| Operation | Owner | Manager | Cashier | Stock keeper |
| --- | --- | --- | --- | --- |
| Dashboard and analytics | Yes | Yes | No | No |
| Finance overview and expenses | Yes | Yes | No | No |
| Customer receipt | Yes | Yes | Yes | No |
| Supplier payout | Yes | Yes | No | No |
| POS and sales invoices | Yes | Yes | Yes | No |
| Cancel POS bill | Yes | Yes | No | No |
| Product creation and stock adjustment | Yes | Yes | No | Yes |
| Purchase order and goods receipt | Yes | Yes | No | Yes |
| Supplier bill, purchase return, PO cancellation | Yes | Yes | No | No |

The sidebar hides features outside the current role, the request proxy blocks direct page access, and APIs repeat the authorization check before data access or mutation.

## Environment configuration

Required production variables:

```text
AUTH_SECRET=<at least 32 random bytes>
AUTH_TRUST_HOST=true
DATABASE_URL=<pooled PostgreSQL connection>
DIRECT_URL=<direct PostgreSQL migration connection>
TRANSACTION_DATABASE_URL=<optional session-mode runtime connection>
APP_URL=https://inventory.example.com
WEBAUTHN_ORIGIN=https://inventory.example.com
WEBAUTHN_RP_ID=inventory.example.com
MFA_ENCRYPTION_KEY=<independent 32-byte-or-longer random secret>
RESEND_API_KEY=<email provider API key>
EMAIL_FROM=Apex Inventory <security@example.com>
```

`AUTH_TRUST_HOST=true` must only be enabled when the application is behind a trusted reverse proxy or hosting platform that validates the Host header. Always deploy over HTTPS. Never commit `.env`, `.env.local`, database URLs, or secrets.

The application uses interactive transactions for invoices, stock, accounting, signup, and security tokens. `TRANSACTION_DATABASE_URL` (or `DIRECT_URL` as a fallback) must therefore use a direct or session-mode PostgreSQL connection, not a transaction-pooler endpoint such as Supabase port 6543.

To revoke every session for one user, increment that user's `session_version` value. Rotate `AUTH_SECRET` only during a planned global logout because rotation invalidates every existing session.

`WEBAUTHN_ORIGIN` must exactly match the public HTTPS origin. `WEBAUTHN_RP_ID` must be that host or a registrable parent domain. Passkeys work on HTTPS (and localhost during development). Use a separate `MFA_ENCRYPTION_KEY` in production; if omitted, the application derives a scoped key from `AUTH_SECRET`.

Email is delivered through the Resend HTTPS API. No SMTP password or email SDK is bundled. Development returns a local preview link when email is not configured; production never exposes tokens in responses.

Optional centralized delivery:

```text
SECURITY_WEBHOOK_URL=https://siem.example.com/apex-events
SECURITY_WEBHOOK_SECRET=<shared signing secret>
```

Webhook bodies are signed in `X-Apex-Signature` as `sha256=<hex HMAC>`. Delivery failure never discards the database event; undelivered events remain visible in the Security Center.

## Audit and incident review

Relevant immutable audit actions include:

- `auth.account.created`
- `auth.login.succeeded`
- `auth.login.failed`
- `auth.login.locked`
- `auth.logout`
- `auth.access.denied`
- `auth.email.verified`
- `auth.password.reset`
- `auth.mfa.enabled` / `auth.mfa.disabled`
- `auth.passkey.added` / `auth.passkey.removed`

Audit rows are protected by a PostgreSQL trigger that rejects updates and deletes. Review repeated login failures, lockouts, denied actions, stock corrections, cancellations, returns, and financial payouts.

## Host-level rate limiting

Application limits are the database-backed fallback. A CDN/WAF must also apply the rules in [HOST_RATE_LIMITING.md](./HOST_RATE_LIMITING.md). Host-level activation cannot be completed from source code because it requires access to the deployed domain and hosting account.

## Remaining production recommendations

These need external services or additional product decisions and were not silently invented:

- Activate and test the documented WAF rules on the production host.
- Configure the email provider and verify the sender domain before accepting public signups.
- Connect `SECURITY_WEBHOOK_URL` to the organization’s SIEM/on-call tool and add alerts for critical events.
- Add automated dependency updates and CI security scanning.
- The current development-only ESLint dependency tree has a moderate `minimatch` advisory; the production dependency audit is clean. Upgrade the lint toolchain when its upstream packages publish the patched range.
- Define a user/session administration screen for owners to disable accounts and revoke sessions.
- Consider OAuth or passkeys for new deployments; Auth.js recommends modern authentication over passwords where practical.

## Verification commands

```bash
npx prisma migrate deploy
npx tsc --noEmit
npx eslint auth.ts proxy.ts app/lib/pos-auth.ts app/lib/auth-security.ts
npm audit --omit=dev
npm run build
npm run security:check
```

References: [Auth.js installation](https://authjs.dev/getting-started/installation?framework=Next.js), [Auth.js Credentials provider](https://authjs.dev/getting-started/authentication/credentials), [SimpleWebAuthn server](https://simplewebauthn.dev/docs/packages/server), [SimpleWebAuthn browser](https://simplewebauthn.dev/docs/packages/browser), and [Next.js authentication guidance](https://nextjs.org/docs/app/guides/authentication).
