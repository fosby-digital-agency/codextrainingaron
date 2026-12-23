# GA4 transaction monitor

Build a private, read-only web dashboard for GA4 ecommerce purchases and refunds.
Use GA4 for analytics monitoring. Use the commerce platform or payment processor
for settled payment status and financial reconciliation.

## Login and authorization

- Use a managed OpenID Connect identity provider with centrally enforced
  phishing-resistant authentication (passkeys or FIDO2 security keys) and
  controlled enrollment and recovery. Default to invite-only access. Require
  active app membership even when the identity provider successfully signs in a
  user. Identify users by the verified issuer and subject.
- Use a maintained authentication library and server-side Authorization Code
  flow with PKCE (S256). Validate state, nonce, token signature, issuer, audience,
  and expiry. Register exact HTTPS callback URLs per environment. Keep identity
  provider tokens server-side.
- Use an opaque, revocable server-side session with a host-only `__Host-` cookie
  set to `Secure`, `HttpOnly`, `SameSite=Lax`, and `Path=/`. Rotate the session
  ID on login and privilege changes. Enforce idle and absolute expiration and
  invalidate sessions on logout or access removal. Protect state-changing
  requests with CSRF checks and require recent authentication for access changes.
- Deny access by default. Check session, role, and GA4 property entitlement on
  every protected server route, report query, and export. Resolve property
  access server-side before reading from a cache or calling MCP. Apply the same
  controls to background jobs and keep their identities property-scoped.
- Use HTTPS for deployed traffic, rate-limit authentication and report routes,
  and prevent shared caching of authenticated responses. Keep login and GA4
  authorization independent even if both use Google.

## GA4 MCP

- Use the official Google Analytics MCP server and pin the reviewed release or
  image digest. Call it from the backend only. For an internal deployment with
  fixed properties, prefer a private `stdio` subprocess under a dedicated,
  keyless workload identity using Application Default Credentials (ADC).
  Isolate the subprocess and pass only the environment variables it needs.
- Grant the GA4 Viewer role on each required property. Use
  `https://www.googleapis.com/auth/analytics.readonly` for Analytics access and
  keep MCP writes disabled. Verify that the deployed credential flow issues
  tokens with the required Analytics scope.
- If per-user GA4 access is needed, use Google's documented authenticated
  Streamable HTTP OAuth deployment behind restricted ingress and TLS. Use
  dedicated MCP credentials, exact redirect URIs, and the user's own GA4
  permissions. Restrict client registration to approved clients or require a
  registration token. Keep app session cookies and app login tokens out of MCP
  requests. Never fall back to a shared identity on authorization failure.
- Allowlist report tools and validate property IDs, date ranges, metrics,
  dimensions, and filters on the server. Bound row counts, query cost, and
  execution time. Treat MCP output as untrusted data and return only the
  fields the dashboard needs.

## Secrets and environments

- Prefer short-lived credentials from an attached workload identity on Google
  Cloud or Workload Identity Federation elsewhere. Use Google Cloud Secret
  Manager or the deployment platform's managed vault for OAuth client secrets
  and other persistent application secrets. Give each workload access only to
  its required secret versions. If delegated OAuth requires refresh tokens,
  keep them in a server-side vault or a KMS-backed encrypted token store with
  access checks per user and per connection. Keep access tokens short-lived.
- Keep secrets out of Git, workspace `.env` files, containers, browser bundles,
  logs, and chat. Commit only placeholders or secret references. Fetch secrets
  at runtime using workload credentials. Keep service-account JSON keys out
  of the deployment. Enable secret access auditing and document ownership,
  rotation, revocation, and recovery.
- Use distinct OAuth clients, workload identities, vault permissions, and GA4
  properties for development and production. Use synthetic data for local
  development and previews by default. For browser previews, use the workspace's
  authenticated Coder preview URL for the actual listening port
  (`$HOME/.local/bin/coder-preview-url PORT`). Check the app via localhost and
  keep the port's access settings. Require app login in deployed previews.

## Transaction data and release checks

- Default to aggregate purchase and refund reporting. If a transaction ID is
  needed, use an opaque, non-PII ID. Keep customer identifiers and payment card
  data out of Analytics, the dashboard, and exports. Show the GA4 property
  time zone, currency, and report date range. Show when the report was fetched
  and distinguish empty, stale, and unavailable results.
- Audit sign-ins, access changes, report access, and exports using minimal
  structured fields. Exclude credentials, cookies, OAuth callback query strings,
  and raw transaction payloads. Scope cached reports to the property and
  applicable access policy. Recheck access before serving cached data.
- Before enabling production access, verify denied requests for missing and
  revoked sessions, unauthorized and cross-property access, blocked MCP writes,
  and missing or revoked GA4 credentials. Verify the approved read succeeds
  with the deployed identity and that responses and logs exclude secrets.

## MVP team and security review

- The lead owns login, property authorization, vault wiring, integration, and
  the release decision. A dashboard agent owns the UI, and a GA4 agent owns the
  read-only MCP reporting integration.
- A security review agent reviews each integrated change that touches login,
  permissions, MCP, secrets, caching, or exports. Use source and configuration
  review and defensive regression checks with synthetic data. Report severity,
  affected code, the security invariant at risk, and the expected behavior.
- A separate security remediation agent fixes confirmed findings and adds
  targeted regression coverage. Coordinate edits with the owner of the affected
  code. The review agent independently checks the patch and regression results
  before closing the finding.
- Start security review as changes land and repeat it before release. Block
  release on unresolved high or critical findings. If agent slots are limited,
  schedule the security roles as implementation agents finish and keep the
  reviewer distinct from the author of the fix.

## References

- [Official Google Analytics MCP documentation](https://developers.google.com/analytics/devguides/MCP)
- [Google Cloud Secret Manager best practices](https://docs.cloud.google.com/secret-manager/docs/best-practices)
- [OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9700.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [GA4 transaction IDs](https://support.google.com/analytics/answer/12313109)
