# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.0.x` | Yes |

## Security Design Principles

- **100% Offline Processing:** Nakkaş processes all photos locally on your device. No images, filenames, or metadata are ever uploaded to external servers.
- **Sandboxed Renderer & Input Hardening:** Desktop windows run with Electron `contextIsolation: true` and `sandbox: true`, strict Content-Security-Policy (CSP), navigation blocking, and Zip-Slip path-traversal rejection on both desktop and Android engines.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities. Instead, use GitHub's [Private Vulnerability Reporting](https://github.com/jigerdev/nakkas-photo/security/advisories/new) on this repository so we can investigate and ship a fix promptly.
