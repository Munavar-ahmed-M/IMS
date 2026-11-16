# Production host rate limiting

The application has persistent database limits, but they only run after a request reaches the server. Configure these rules at the CDN, reverse proxy, or WAF and key them by the trusted client IP.

| Priority | Match | Limit | Action |
| --- | --- | --- | --- |
| 1 | `POST /api/auth/callback/credentials` | 10 requests / 15 minutes / IP | Block for 30 minutes |
| 2 | `POST /api/auth/signup` | 5 requests / hour / IP | Block for 1 hour |
| 3 | `POST /api/auth/password/*` | 10 requests / 15 minutes / IP | Block for 30 minutes |
| 4 | `POST /api/auth/email/*` | 5 requests / hour / IP | Block for 1 hour |
| 5 | `POST /api/auth/passkeys/*` | 20 requests / 15 minutes / IP | Block for 30 minutes |
| 6 | All `/api/*` | 300 requests / minute / IP | Challenge, then block |

Operational requirements:

- Trust forwarded IP headers only from the hosting provider or reverse proxy.
- Keep `/api/auth/session` and static assets outside strict login rules so the UI remains usable.
- Return HTTP 429 with `Retry-After`; do not redirect blocked API calls.
- Log rule ID, hashed source IP, country, path, and action to the central security platform.
- Alert on distributed login failures, repeated critical events, and sudden 429 spikes.
- Test rules in log-only mode, then enable blocking. Confirm that office NAT users and automated health checks are not accidentally blocked.

Activation checklist:

1. Set the real production domain and trusted proxy chain.
2. Apply the six rules above in the hosting account.
3. Run controlled burst tests from a non-production IP.
4. Confirm 429 responses and central log delivery.
5. Re-test after every proxy, CDN, or authentication-route change.
