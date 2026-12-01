# Vintage Advertising client portal

Static site for portal.vintageadvertising.online. It talks to the Vintage API at api.vintageadvertising.online and holds no keys or secrets.

## Screens
Sign in, create account, forgot and reset password, email confirmation, organisation invitations, Home, Projects (progress, messages, change requests, files), Billing (bank transfer details, mark as sent, proof of payment, services, order a package), Forms (the 12 onboarding and agreement forms), Custom orders (quote, deposit, revisions, cancel), Handover (review, approve, package, acceptance), Team, Account.

## Files
- `index.html`: page shell and Content-Security-Policy (scripts only from this site, network only to the API)
- `config.js`: the API address, the only setting
- `assets/`: `core.js` (helpers), `main.js` (sign-in screens, router, home), one file per area
- `CNAME`: custom domain for GitHub Pages

## Going live
1. Merge this branch into `main` and set GitHub Pages to `main` / root with the custom domain `portal.vintageadvertising.online`.
2. Merge the backend branch `portal-email-links` (confirm-email and reset-password emails must open this site, `PORTAL_ORIGIN` must be set on Railway). Invitation emails already do.
3. Tick Enforce HTTPS once the certificate is ready.

## Local testing
Serve the folder with any static server and point `config.js` at a local API. Change `connect-src` in the CSP to match while testing.
