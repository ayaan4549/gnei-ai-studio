# Hostinger deployment requirements (approval required)

Do not deploy until GNEI AI Labs approves a production release.

1. Build with `cd studio && bun run build`.
2. Publish the contents of `studio/dist/` to the document root for `studio.gneiai.co.uk`.
3. Configure the public Studio backend environment values at build time: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_SUPABASE_PROJECT_ID`. These are browser-publishable values, not private keys.
4. Add an SPA fallback so unknown paths serve `index.html` with HTTP 200. Required for `/dashboard`, `/library`, `/account` and `/reset-password` refreshes. Do not redirect genuine missing assets to the app.
5. In Studio's Cloud Auth settings, set Site URL to `https://studio.gneiai.co.uk` and allow that origin for confirmation/recovery redirects. Add the final preview origin during testing if needed.
6. Enable HTTPS and verify registration confirmation, recovery, login, logout and two-user isolation on the approved deployment.
7. Keep the existing `gneiai.co.uk` website and its DNS records unchanged. Add only the Studio subdomain after approval.

For Apache/LiteSpeed hosting, the SPA fallback commonly uses `.htaccess`; confirm the exact Hostinger plan and document-root convention before adding it. No production configuration has been applied in Phase 2.

## Future engine hand-off
Replace only the mock worker's completion internals with an authenticated, durable job dispatcher. Validate quotas and ownership server-side, keep ComfyUI/GPU credentials in backend secrets, store outputs privately, and make worker callbacks idempotent. Do not expose GPU or storage credentials to the browser.
