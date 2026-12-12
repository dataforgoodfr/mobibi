import type { Endpoint, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import { consumeMagicLink, getServerURL, peekMagicLink, sendMagicLink } from '@/lib/magicLink'
import { isLocale, type Locale, PUBLIC_LOCALES } from '@/lib/locale'
import type { MagicLink } from '@/payload-types'

export const readLang = (value: unknown): (typeof PUBLIC_LOCALES)[number] =>
  typeof value === 'string' && isLocale(value) ? value : 'fr'

/**
 * `req.data` is only auto-populated for Payload's *internal* endpoints —
 * `wrapInternalEndpoints` (`node_modules/payload/dist/utilities/wrapInternalEndpoints.js`)
 * runs `addDataAndFileToRequest` around the built-in `/login`, `/logout`, …
 * handlers specifically, and custom `collection.endpoints` entries (these)
 * are never wrapped that way. Parse the body directly instead.
 */
export const readJsonBody = async (req: PayloadRequest): Promise<Record<string, unknown>> => {
  try {
    return (await req.json?.()) ?? {}
  } catch {
    return {}
  }
}

/**
 * THE « anonymous visitor gets a link » path, shared by all three endpoints
 * that end that way: « Se connecter » (below), « Je signe la pétition »
 * (`signPetition.ts`) and « J'ai interpellé » (`submitInterpellation.ts`).
 * Each of them reads the same two fields off the body, rejects the same two
 * ways, and hands back the same envelope — so the identity-collection rules
 * live here rather than in three near-copies that can drift apart.
 *
 * Returns a ready `Response` for every outcome, error or not: the callers'
 * remaining job is to decide the intent, which is the only thing that actually
 * differs between them.
 *
 * The email always goes out (via whatever `payload.config.email` adapter is
 * configured — see `src/lib/email.ts`, which in dev logs the full body, link
 * included, to the console). Outside production the response ALSO carries the
 * raw token, so e2e tests can jump straight to `verifyMagicLinkPage`
 * without a real inbox; no modal ever reads it, and a human developer copies
 * the link from the terminal like anyone else.
 */
export const issueMagicLink = async (
  req: PayloadRequest,
  {
    body,
    lang,
    intent,
  }: { body: Record<string, unknown>; lang: Locale; intent?: MagicLink['intent'] },
): Promise<Response> => {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  // Required even when only signing in: the link may create the account, and
  // `citizens.pseudo` is the only name a citizen is ever displayed under.
  const pseudo = typeof body.pseudo === 'string' ? body.pseudo.trim() : ''

  if (!email) {
    return Response.json({ error: 'Une adresse email est requise.' }, { status: 400 })
  }

  if (!pseudo) {
    return Response.json({ error: 'Un pseudo est requis.' }, { status: 400 })
  }

  let rawToken: string
  try {
    rawToken = await sendMagicLink(req, { email, pseudo, lang, intent })
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: 'Cette adresse email ne semble pas valide.' }, { status: 400 })
    }
    throw error
  }

  return Response.json({
    status: 'link-sent',
    email,
    ...(process.env.NODE_ENV !== 'production' ? { devToken: rawToken } : {}),
  })
}

/** Requests a plain sign-in link — no pending action attached. */
export const requestMagicLink: Endpoint = {
  path: '/magic-link',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    const body = await readJsonBody(req)
    return issueMagicLink(req, { body, lang: readLang(body.lang) })
  },
}

const escapeHTML = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const redirect = (location: string, status: number, cookie?: string): Response => {
  const headers = new Headers({ Location: location })
  if (cookie) headers.append('Set-Cookie', cookie)
  return new Response(null, { status, headers })
}

const expiredURL = (lang: Locale): string => `${getServerURL()}/${lang}?magicLink=expired`

/**
 * The URL a real emailed link points at. A GET must never redeem: mail
 * scanners and link-preview bots open every URL in an email, and would burn the
 * link (and write the pending signature / interpellation) before the citizen
 * clicks. So this only checks the token and serves a « Confirmer » page whose
 * plain HTML form POSTs it to `confirmMagicLink` — deliberately no JavaScript
 * auto-submit, since some scanners run scripts. The token goes in the form
 * body, never in a URL a scanner could follow. The button disables itself on
 * submit: a second click would cancel the first POST and lose its cookie.
 */
export const verifyMagicLinkPage: Endpoint = {
  path: '/magic-link/verify',
  method: 'get',
  handler: async (req: PayloadRequest) => {
    const url = new URL(req.url ?? '', 'http://localhost')
    const token = url.searchParams.get('token')
    // Only used for the failure redirect, where there is no row to read a
    // trustworthy `lang` back from.
    const fallbackLang = readLang(url.searchParams.get('lang'))

    const link = token ? await peekMagicLink(req, token) : null
    if (!token || !link) return redirect(expiredURL(fallbackLang), 302)

    const { title } = link
    const html = `<!doctype html>
<html lang="${link.lang}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex">
    <title>${escapeHTML(title)}</title>
  </head>
  <body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem;text-align:center">
    <h1>${escapeHTML(title)}</h1>
    <form method="post" action="/api/citizens/magic-link/verify" onsubmit="this.querySelector('button').disabled=true">
      <input type="hidden" name="token" value="${escapeHTML(token)}">
      <input type="hidden" name="lang" value="${link.lang}">
      <button type="submit" style="font-size:1.1rem;padding:.7rem 1.5rem;cursor:pointer">Confirmer</button>
    </form>
  </body>
</html>`

    return new Response(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  },
}

/**
 * Redeems the token the confirm page POSTed: sets the session cookie and
 * follows the destination the intent decided (`performIntent`, in
 * `src/lib/magicLink.ts` — built from the row, never from this request); on
 * failure redirects to the locale's home with a flag the UI can read. 303, so
 * the browser turns the POST into a GET on the destination.
 */
export const confirmMagicLink: Endpoint = {
  path: '/magic-link/verify',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    // The session cookie is SameSite=Lax (`createCitizenSession`, in
    // `src/lib/citizenSession.ts`), which does not stop a cross-site form POST
    // from reaching this endpoint: such a form could sign the visitor into an
    // attacker's account with the attacker's own token. Refuse before the token
    // is even read. `Sec-Fetch-Site` still holds when the site is served from
    // another address than `getServerURL()` (a www redirect) or sends
    // `Origin: null`; `Origin` covers browsers that don't send it.
    const sameOrigin =
      req.headers.get('sec-fetch-site') === 'same-origin' ||
      req.headers.get('origin') === new URL(getServerURL()).origin
    if (!sameOrigin) {
      return new Response('Forbidden', { status: 403 })
    }

    const form = await req.formData?.().catch(() => null)
    const token = form?.get('token')
    const lang = readLang(form?.get('lang'))

    const result = typeof token === 'string' && token ? await consumeMagicLink(req, token) : null

    return result
      ? redirect(`${getServerURL()}${result.redirectTo}`, 303, result.cookie)
      : redirect(expiredURL(lang), 303)
  },
}
