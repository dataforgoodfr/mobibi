# Follow-ups — magic-link confirm step (#9)

- **A link with no pseudo is burnt by the POST.** `consumeMagicLink` claims the link, _then_ refuses when there is no pseudo and no existing citizen. A legacy/hand-made row would show « Confirmer » and then redirect to `?magicLink=expired`. Pre-existing; fix alongside the transaction work in #10 (check before claiming, or roll the claim back).
- **No Origin check on the confirm POST.** Cookie is `SameSite=Lax`, so a cross-site form posting an attacker's own valid token can sign a victim into the attacker's account (login CSRF). Same exposure as the old GET. Cheap hardening: reject a POST whose `Origin` is not the server origin.
- **English copy.** The confirm page copy table is keyed by `Locale`; add the `en` entries when `en` joins `PUBLIC_LOCALES` (the compiler will demand them).
- **e2e not run in the session that wrote this** (port 3000 was taken); run `pnpm test:e2e` for `auth` and `frontend` specs.
