import type { PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'

import { areasLookup } from '@/endpoints/areasLookup'

const lookup = (query: string) =>
  areasLookup.handler({ url: `http://localhost/api/areas/lookup?${query}` } as PayloadRequest)

describe('GET /api/areas/lookup', () => {
  it('returns the circonscription containing the point, with a normalised code', async () => {
    const res = await lookup('lat=45.1885&lon=5.7245') // Grenoble
    const { areas } = await res.json()

    expect(areas).toHaveLength(1)
    expect(areas[0].code).toMatch(/^fr-circo:38-0\d$/)
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=86400')
  })

  it('keeps the letters of Corsican department codes', async () => {
    const { areas } = await (await lookup('lat=41.9192&lon=8.7386')).json() // Ajaccio
    expect(areas[0].code).toMatch(/^fr-circo:2A-0\d$/)
  })

  it('answers 200 with no area at sea', async () => {
    const res = await lookup('lat=45&lon=-20')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ areas: [] })
  })

  it.each(['', 'lat=45', 'lat=&lon=5', 'lat=abc&lon=5', 'lat=91&lon=5', 'lat=45&lon=181'])(
    'rejects invalid parameters (%s)',
    async (query) => {
      await expect(lookup(query)).rejects.toMatchObject({ status: 400 })
    },
  )
})
