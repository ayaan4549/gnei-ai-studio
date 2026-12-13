# Moving from Lovable Cloud to the Studio's own Supabase project

## Why
The first version ran on a Lovable Cloud backend inside the GNEI AI Labs
website's Lovable workspace. The owner did not directly hold its admin keys,
backups or billing. The Studio now has its own repository and its own Supabase
project under GNEI AI Labs' control.

## Data
The Lovable Cloud backend only ever held **test accounts and mock creations**
(no real users, no real images). The plan is therefore a **clean start**: no
data is copied. Test users simply sign up again on the new project.

If real data had existed, it would have needed an export of `auth.users` plus
the four public tables; that is not needed here.

## Steps
1. Create the Supabase project (London region, eu-west-2) under the Studio's own account.
2. Apply migrations and deploy functions (see SETUP.md section 2).
3. Set function secrets and auth URLs (SETUP.md sections 1 and 3).
4. Put the new URL and publishable key in `.env`.
5. Sign up a test user, grant the first admin, and run the manual checks below.
6. Leave the Lovable Cloud backend untouched until the new one is verified; it can then be retired.

## Manual checks after setup
- Register, confirm email, sign in, sign out, reset password.
- Create a mock image: it appears in My Creations even if the tab is closed straight after submitting.
- An 11th image in 24 hours is refused with a clear message.
- A second user sees none of the first user's jobs, creations or files.
- Delete account removes the user and their creations.

## What stays in the `gnei-ai-labs` repository
Nothing is removed from the website repository by this move. The old
`studio/` folder, `drizzle/` and `supabase/` files there can be deleted in a
separate, reviewed change once this repository is confirmed working. That
change needs the owner's approval because it touches the website repo.
