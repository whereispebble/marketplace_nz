# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## RoadMarket support and moderation

The public help page is at `/help`. The contact form and the direct email link use `mail@roadmarket.co.nz`. Resend sends contact requests and moderation alerts from `no-reply@roadmarket.co.nz`; the contact form puts the visitor address in Reply-To so the team can reply from the Google Workspace inbox. The in-app listing and profile reports go to a private queue at `/moderation`.

1. Apply `supabase/2026-12-01-support-moderation.sql` to the RoadMarket project. In Supabase SQL Editor, grant access only to the specified RoadMarket account after checking its ID in Authentication → Users:

   ```sql
   insert into public.moderation_members (user_id)
   values ('REPLACE_WITH_THE_AUTH_USER_UUID')
   on conflict do nothing;
   ```

2. Verify `roadmarket.co.nz` in Resend and create a sending-only API key restricted to that domain. Add `RESEND_API_KEY` as a server-only secret in Vercel Production, and set `MAIL_FROM_ADDRESS=no-reply@roadmarket.co.nz`. The recipient stays fixed at `mail@roadmarket.co.nz`, and the existing Workspace mailbox continues to receive support mail. Resend uses `smtp.resend.com:465` with username `resend` and the API key as its SMTP password. Gmail app passwords and the Google OAuth Client Secret are not used for delivery. See [Resend SMTP](https://resend.com/docs/send-with-smtp).
3. Create a [Cloudflare Turnstile widget](https://developers.cloudflare.com/turnstile/get-started/) for the public hostname. Set `VITE_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` plus `SUPPORT_ALLOWED_HOSTS` as a comma-separated list of exact hostnames, without schemes. Deploy to Vercel with these settings. Plain Vite serves the UI locally, while Vercel runs the email endpoints. Until a site key is set, the help page shows the email link instead of the form.
4. To enable moderation emails, generate a random `MODERATION_ALERT_SECRET` of at least 32 characters and use the same secret on Vercel and in Supabase Vault. In the Vault dashboard, add `roadmarket_moderation_alert_secret` and `roadmarket_moderation_alert_url`. Set the URL to the canonical deployment's HTTPS address followed by `/api/moderation-alerts`. Enable Vault if needed and apply `supabase/2026-12-01-support-gmail.sql`. Supabase Cron checks every five minutes and sends only case references. The alert job retries failed deliveries while a case is still new. The queue remains available even when email delivery fails.
5. Before announcing support, submit a message while signed out and confirm it reaches Gmail and can be replied to. In a staging or test account, submit a listing report and a profile report. Check that ordinary accounts cannot open or update the queue. As the designated moderator, confirm the badge and email, find a case by its reference, and save its outcome.

Review Gmail and the moderation queue every business day. Prioritise scam reports and compromised accounts, acknowledge when more time is needed, and record the reason for closing each report. Keep private evidence in the case and out of email.
