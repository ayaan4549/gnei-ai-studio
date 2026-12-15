# Authentication email setup (Resend)

This project uses Supabase Auth for sign-up confirmation and password resets. The app already calls Supabase's standard `signUp` and `resetPasswordForEmail` APIs; no Resend SDK or browser-side email key is required.

## Before you start

You need:
- Access to the GNEI AI Studio Supabase project.
- Access to the DNS settings for a domain you control.
- A Resend account and an API key created for SMTP use.

Do not put a Resend API key in Vite environment variables, frontend code, GitHub, or a public repository.

## 1. Verify a sending domain in Resend

1. Add a sending domain in the Resend dashboard.
2. Copy the DNS records Resend provides into the domain's DNS provider.
3. Wait until Resend reports the domain as verified.
4. Choose a sender address on that verified domain, for example `studio@your-verified-domain`.

Use a domain you control. Do not use a made-up sender address or a domain that has not been verified.

## 2. Configure Supabase custom SMTP

In the Supabase project dashboard, open **Authentication → Settings → SMTP Settings** (the exact menu label may vary).

Enable custom SMTP and enter:

| Setting | Value |
|---|---|
| Sender email | The sender address on your verified Resend domain |
| Sender name | GNEI AI Studio |
| Host | `smtp.resend.com` |
| Port | `465` (SSL) or `587` (STARTTLS) |
| Username | `resend` |
| Password | The Resend API key |

Save the settings. Keep the API key only in the Supabase dashboard's SMTP password field.

## 3. Review Supabase Auth email templates

In **Authentication → Email Templates**, review at least:
- Confirm signup
- Reset password

Keep the Supabase-provided confirmation and recovery URL variables in the templates. Do not replace them with a hard-coded preview URL: the redirect is supplied by the app and must be allowed in Supabase URL Configuration.

Suggested subject lines:
- Confirm signup: `Confirm your GNEI AI Studio account`
- Reset password: `Reset your GNEI AI Studio password`

The templates should clearly identify GNEI AI Studio and explain why the recipient received the email. Do not include passwords, API keys, or private generation content.

## 4. Check redirect URLs

In **Authentication → URL Configuration**:
- Keep the current Site URL appropriate for the deployed preview.
- Add the exact preview origin and the reset route to the allowed redirect URLs.
- Keep localhost redirect URLs only if local development is still used.

The current app sends:
- Sign-up confirmation: the app base URL.
- Password recovery: `/reset-password` under the app base URL.

Do not change the production website's DNS or URL settings as part of this task.

## 5. Test before inviting testers

Use a dedicated test account and verify:

1. A new allowlisted tester can register.
2. The confirmation email arrives and its link returns to the correct preview.
3. An uninvited address is still rejected by the database allowlist.
4. A confirmed tester can sign in.
5. Forgot password sends a recovery email.
6. The recovery link opens the app's reset-password page and the new password works.
7. An invalid or expired link displays a useful error.
8. Email delivery failures are visible in Supabase Auth logs and Resend logs.

Do not disable the signup allowlist or email confirmation to work around delivery problems. Do not invite external testers until all checks pass.

## 6. Rate limits and deliverability

After custom SMTP is working, review Supabase Auth's email rate limits and Resend's current account limits. Increase Supabase limits only to a level supported by the Resend account and expected tester volume. Avoid turning off rate limiting.

For production, configure SPF, DKIM and DMARC as recommended by Resend. Monitor bounces and complaints, and send only account-related emails to users who requested them.

## Rollback

If delivery fails, disable custom SMTP in Supabase and restore the previous settings. The app code does not need to change. Do not expose or commit the SMTP password during troubleshooting.
