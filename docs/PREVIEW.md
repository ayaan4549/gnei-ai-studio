# Private preview (not production)

- URL: https://ayaan4549.github.io/gnei-ai-studio/
- Host: GitHub Pages, served from the `gh-pages` branch (built files only).
- Backend: the dedicated Studio Supabase project. The browser bundle contains only
  the Supabase URL and publishable key.
- Access: only emails in `public.signup_allowlist` can register. Anyone else gets
  an error at sign-up. Add a tester (SQL editor):

  ```sql
  insert into public.signup_allowlist (email, note) values ('tester@example.com', 'preview tester');
  ```

- Supabase Auth > URL Configuration must list the preview URL as Site URL or as a
  redirect URL (`https://ayaan4549.github.io/gnei-ai-studio/**`).

## Rebuild and publish

```bash
VITE_BASE=/gnei-ai-studio/ bun run build
cp dist/index.html dist/404.html   # SPA fallback for deep links on GitHub Pages
touch dist/.nojekyll
# commit the contents of dist/ to the gh-pages branch
```

To take the preview down, turn off GitHub Pages in the repository settings.
