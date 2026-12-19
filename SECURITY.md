# Security Policy

FlowDesk is an engineering assessment application using **fictional data only**. It is **not** designed, audited, or certified for real patient data (PHI/PII) or clinical production use.

## Reporting a Vulnerability

If you discover a security defect in this repository:

1. Do **not** open a public issue containing exploit details, secrets, or tokens.
2. Contact the repository maintainer directly with a concise reproduction description and the affected file or route path.
3. Rotate any potentially affected credentials immediately if a secret was inadvertently exposed.

## Known Assessment Boundaries

- No independent penetration test or formal compliance certification has been performed.
- Live Clerk OAuth and Neon TLS deployment flows require external account credentials before being exercised end-to-end.
- See `docs/security.md` for the full threat model, implemented controls, and known limitations.
