## What changed

## Why

## Checklist
- [ ] `pnpm typecheck` and `pnpm test` pass locally
- [ ] Schema changed? Ran `pnpm db:generate` and committed the migration
- [ ] New endpoint enforces authorization in `@around-you/api-core` (not just the route)
- [ ] No secrets, tokens or real user data in code, tests or screenshots
- [ ] Privacy-affecting change (location, cameras, sharing)? Updated SECURITY.md / disclosures
- [ ] BUILD_STATUS.md and CHANGELOG.md updated
