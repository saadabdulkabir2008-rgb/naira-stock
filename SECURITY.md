# Security

- Passwords use salted PBKDF2-SHA256, never plaintext.
- Sessions use high-entropy opaque tokens and expire after eight hours.
- Protected APIs require sessions and role checks.
- Pydantic validates request bodies.
- SQLAlchemy parameterises database queries.
- CORS is restricted by the `CORS_ORIGINS` setting.
- Demo-only operations do not call payment or market providers.
- Important actions are written to the audit log.
- Uploaded media is stored outside the database and outside the static web root.
- Media links are short-lived HMAC signatures bound to a user and media asset; student authorization is rechecked when a stream or asset is fetched.
- Video extensions and file signatures, upload sizes, image signatures, caption formats and material extensions are validated server-side.
- Published media is restricted by active enrolment, programme, cohort, package and account state.
- The reset action is restricted to executive demo accounts.

## Known limitations

This is a first demonstration implementation, not production identity infrastructure. Before production, add CSRF protection appropriate to the deployment model, secure cookies or an OAuth provider, managed database migrations, TLS, rate limiting, upload validation, backup automation and secret rotation.

