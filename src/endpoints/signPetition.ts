import type { Endpoint, PayloadRequest } from 'payload'
import { APIError, ValidationError } from 'payload'

import { issueMagicLink, readJsonBody, readLang } from '@/endpoints/magicLink'
import { snapshotAnswers } from '@/lib/answers'
import { ANSWER_TOO_LONG_ERROR, MAX_CITY_LENGTH } from '@/lib/limits'
import { createSignature, type PendingSignature } from '@/lib/signatures'

/**
 * « Je signe la pétition ». Two outcomes, one endpoint:
 *
 * - a citizen with a session signs immediately (`signed`) — a session is only
 *   ever minted by magic-link redemption, so they are verified by construction
 *   and nothing else needs checking;
 * - anyone else gets a magic link carrying the filled-in form as its intent
 *   (`link-sent`), written only once they click it. Per CLAUDE.md: no
 *   optimistic counters, the citizen acts before having an account.
 */
export const signPetition: Endpoint = {
  path: '/:id/sign',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    const petitionId = req.routeParams?.id
    if (!petitionId) throw new APIError('Missing petition id', 400)

    const body = await readJsonBody(req)
    const lang = readLang(body.lang)

    // `overrideAccess: false` so a draft petition 404s here exactly as it does
    // on its page — same guard as `endpoints/recentSignatures.ts`. `locale`
    // matters: it decides which `additionalFields` labels get snapshotted.
    const petition = await req.payload
      .findByID({
        collection: 'petitions',
        id: petitionId as string,
        depth: 0,
        locale: lang,
        req,
        overrideAccess: false,
      })
      .catch(() => null)

    if (!petition) throw new APIError('Not found', 404)

    if (petition.status !== 'active') {
      return Response.json(
        { error: "Cette pétition n'est plus ouverte à la signature." },
        { status: 400 },
      )
    }

    const city = typeof body.city === 'string' ? body.city.trim() || undefined : undefined
    if (city && city.length > MAX_CITY_LENGTH) {
      return Response.json(
        { error: `Le nom de ville est trop long (${MAX_CITY_LENGTH} caractères maximum).` },
        { status: 400 },
      )
    }

    const responses = snapshotAnswers(petition.additionalFields, body.responses)
    if (responses === null) {
      return Response.json({ error: ANSWER_TOO_LONG_ERROR }, { status: 400 })
    }

    const pending: PendingSignature = { petitionId: petition.id, city, responses }

    // Signed in: the account already carries a pseudo (`citizens.pseudo` is
    // required), so nothing about the identity is submitted here — only the
    // signature itself.
    if (req.user?.collection === 'citizens') {
      try {
        await createSignature(req, req.user.id, pending)
      } catch (error) {
        // The one-signature-per-citizen rule: the hook, or the unique index on a
        // race. Not an error the citizen did anything wrong with — the UI just
        // says they already signed.
        if (error instanceof ValidationError) return Response.json({ status: 'already-signed' })
        throw error
      }
      return Response.json({ status: 'signed' })
    }

    return issueMagicLink(req, {
      body,
      lang,
      intent: { type: 'petition-signature', payload: pending },
    })
  },
}
