# Vintage Advertising client portal

Static site for portal.vintageadvertising.online. It talks to the Vintage API at api.vintageadvertising.online and holds no keys or secrets.

## Screens
Sign in, create account, forgot and reset password, email confirmation, organisation invitations, Home, Projects (progress, messages, change requests, files), Billing (bank transfer details, mark as sent, proof of payment, monthly services, refund requests, order a package), Forms (the 12 onboarding and agreement forms), Custom orders (quote, deposit, revisions, cancel), Handover (review, approve, package, acceptance), Team, Account.

Vintage sells AI Automation, Website Design and Development, and Custom Solutions. The chatbot conversation meter and the marketing plan switcher were removed in platform v2 because the backend no longer has those features.

## Files
- `index.html`: page shell and Content-Security-Policy (scripts only from this site, network only to the API)
- `config.js`: the API address, the only setting
- `assets/`: `core.js` (helpers), `main.js` (sign-in screens, router, home), one file per area
- `CNAME`: custom domain for GitHub Pages

## Going live
1. When this branch (`dev/platform-v2`) is ready, merge it into `main` (a person does that, not an agent) and set GitHub Pages to `main` / root with the custom domain `portal.vintageadvertising.online`.
2. Deploy the matching backend release and set `PORTAL_ORIGIN=https://portal.vintageadvertising.online` on Railway, so confirm-email, reset-password and invitation emails open this site.
3. Tick Enforce HTTPS once the certificate is ready.

## Local testing
Serve the folder with any static server and point `config.js` at a local API. Change `connect-src` in the CSP to match while testing.
