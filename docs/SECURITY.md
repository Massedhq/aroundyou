# Security & privacy model

## Threats we design against
Stalking via location sharing · unauthorized camera access · account takeover · insider (admin) abuse · cross-tenant data leaks · credential theft from the DB · SSRF through camera URLs · abuse of community reports.

## Controls (implemented)
| Area | Control | Where |
|---|---|---|
| Passwords | argon2id (19 MiB, t=2), constant-time dummy check for unknown emails, generic errors | `authentication/password.ts`, `api-core/auth-service.ts` |
| Brute force | Per-account exponential lockout after 5 failures; per-IP route rate limits | `onLoginFailure`, `lib/http.ts` |
| Sessions | 15-min HS256 JWT bound to a revocable session row (checked every request); rotating refresh tokens; **reuse ⇒ whole family revoked**; password reset signs out everywhere | `tokens.ts`, `auth-service.ts` |
| MFA | TOTP (RFC 6238 test vectors), replay-protected, secret AES-GCM encrypted; admin actions require an MFA session | `crypto.ts`, `admin-service.ts` |
| Secrets at rest | AES-256-GCM with key ids for rotation (camera creds, OAuth tokens, TOTP) | `encryptField` |
| Mobile tokens | iOS Keychain / Android Keystore (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) | `apps/mobile/services/secure-tokens.ts` |
| Location privacy | Sharing defaults to paused; only the subject can change it; precise/approximate (deterministic 2-dp grid, not averageable); expiry; separate history consent; blocks; geofence alerts only while sharing | `policy.ts`, `circles-service.ts` |
| Camera privacy | Owner/manager/viewer grants with expiry and revocation; privacy mode; existence hidden (404) from non-grantees | `camera-engine/access.ts` |
| Admin least privilege | Roles support/moderator/ops/super. **No permission exists** for camera feeds or precise location history. All admin actions audited | `policy.ts`, `admin-service.ts` |
| Network | Camera hosts must be private LAN (blocks public IPs and 169.254.x metadata); cameras reached only via outbound bridge connections; go2rtc bound to localhost | `isPrivateLanHost`, bridge |
| Web | CSP, HSTS, frame-deny, nosniff, Referrer-Policy, Permissions-Policy, no-store on API, same-origin check on mutating requests, UUID-validated path params, 1 MB body cap | `next.config.ts`, `lib/http.ts` |
| Abuse | Report rate limits, trust scoring, moderation queue for new/low-trust reporters, auto-removal on rejections, user blocking and abuse reports | `navigation-engine/road-reports.ts` |
| Audit | Append-only `security_audit_logs` (logins, failures, refresh reuse, sharing consent, camera live views, shares, admin actions) | `core.ts#audit` |
| Supply chain | `pnpm audit` + gitleaks in CI, Dependabot | `.github/` |

## Known gaps / next steps
- Rate limiting is **per serverless instance**. For production scale, back it with Upstash Redis (free tier) or Vercel WAF rules.
- Web tokens are stored in `sessionStorage` (tab-scoped) and rely on CSP. Moving the refresh token to an httpOnly cookie is planned.
- Add Postgres row-level security as defence-in-depth.
- Realtime sockets trust the JWT until it expires (≤15 min) rather than checking revocation on every message. Payloads are hints only, so revoked users learn nothing sensitive.
- Third-party penetration test before public launch.

## Reporting a vulnerability
Email security@<your-domain> (set this up before launch). Please don't open public issues for vulnerabilities.

## Compliance to-do before production (needs counsel)
COPPA (under-13 guardian flow + verifiable consent), CCPA/CPRA and state privacy laws (including the Texas Data Privacy and Security Act), GDPR if serving the EU, Apple/Google background-location review, and state wiretap/recording laws for camera audio. Drafts are in `docs/legal/` and are **not legal advice**.
