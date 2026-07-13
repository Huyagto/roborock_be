# Backend Known Issues

Last reviewed: 2026-07-13

## Open application defects

No unresolved high, medium or low application defect is currently documented after the security and workflow hardening pass.

## Deployment requirements

These are environment responsibilities, not code defects:

- Production must define an explicit comma-separated `CORS_ORIGINS`. Startup fails fast when it is missing or contains `*` while credentials are enabled.
- Production should collect the structured JSON error events emitted to stdout. The local JSON-lines file remains available for the System Admin error-log screen.
- Refresh cookies require HTTPS with `AUTH_COOKIE_SECURE=true` in production.
- Payment and shipping stay sandbox/mock for this thesis system; do not replace the configured endpoints with live providers.

## Controls now implemented

- Auth loads only the user id, role name and permission keys needed by authorization. It deliberately avoids permission TTL caching so revocations take effect on the next request.
- Cart and delivery-profile routes use capabilities instead of hard-coded customer role checks while service ownership remains scoped to the authenticated user.
- SSE applies per-user/global connection caps, heartbeat, reconnect delay, proxy no-buffer header, maximum connection lifetime and deterministic cleanup.
- Upload routes apply byte limits, request rate limits and file-signature verification in addition to MIME checks.
- Error logs are sanitized structured records written to both the local admin-readable log and stdout for centralized collection.
- Source files under `src` were scanned for common mojibake sequences; none remain.
