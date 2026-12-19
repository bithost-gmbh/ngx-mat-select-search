# Security Policy

## Supported Versions

Security fixes are released on the latest major/minor version of `ngx-mat-select-search` (currently supporting Angular 17–22 via `peerDependencies`).

| Version | Supported |
| ------- | --------- |
| Latest (`9.x`) | Yes |
| `< 9.0.0` | No — please upgrade to the latest release |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately through GitHub's **Private Vulnerability Reporting** feature on this repository:

- https://github.com/bithost-gmbh/ngx-mat-select-search/security/advisories/new

Please include:

- Affected version(s) of `ngx-mat-select-search` (and Angular / `@angular/material`, if relevant)
- A concise description of the issue and impact
- Minimal reproduction steps or proof-of-concept

We aim to acknowledge reports promptly, coordinate a fix privately, and publish an advisory and patched release once verified.

## Release & Supply-Chain Verification

- Official releases are published to npm exclusively from GitHub Actions using stage-only **npm OIDC Trusted Publishing** with **SLSA v1 provenance** and mandatory maintainer **2FA approval**.
- You can verify package provenance with:

  ```bash
  npm audit signatures
  ```
