# Admin and student sign-in

Everyone uses https://nairastock-academy.pages.dev/login. There is no role selector. The server assigns permissions from the account record.

## Main admin

The first-login file is outside the repository. Give the temporary email and password privately to the intended main admin. The first sign-in opens setup. Enter a personal name, a different email twice and a new password twice. This authorizes a permanent account using the one-time credential. It does not test inbox ownership. Verify spelling carefully. The original email does not become an admin login.

## Adding accounts

Open Admin portal → Accounts. Enter the person's name and email and select Student, or Admin if signed in as the main admin. Create the account and deliver the temporary password privately. The recipient uses the same sign-in page within 48 hours and chooses a permanent password. These are academy accounts only. No email mailbox is created.

## Hosted release

The hosted database applies supabase/release/two-portals.sql followed by supabase/release/shared-login.sql. The activate-account function must be deployed with server-only service credentials. scripts/prepare-main-admin.mjs prepares a replacement verifier for an unclaimed initial record and writes the credential outside the site. Applying the generated SQL is a separate trusted operation. Do not use the older link-based setup, legacy staff-invite or create-ceo scripts against this release. External password recovery mail still needs an SMTP provider. Infrastructure access is managed separately.
