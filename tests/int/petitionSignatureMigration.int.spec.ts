import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { up } from '@/migrations/20261212_212137_unique_petition_signature'
import config from '@/payload.config'

let payload: Payload

const rollback = new Error('rollback')

describe('unique petition signature migration', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  it('removes existing duplicates and recounts only the petitions that had some', async () => {
    const db = payload.db as unknown as {
      drizzle: {
        transaction: (run: (tx: Parameters<typeof up>[0]['db']) => Promise<void>) => Promise<void>
      }
    }
    const run = Date.now()

    // All inside one rolled-back transaction: the duplicates can only exist once
    // the index is dropped, and neither must outlive the test.
    await expect(
      db.drizzle.transaction(async (tx) => {
        const rows = async (query: ReturnType<typeof sql>) =>
          (await tx.execute(query)).rows as { id: number; signature_count: string }[]
        const organization = (
          await rows(
            sql`INSERT INTO organizations (name, slug) VALUES ('Migration', ${`mig-${run}`}) RETURNING id`,
          )
        )[0].id
        const petition = async (slug: string, count: number) =>
          (
            await rows(
              sql`INSERT INTO petitions (organization_id, slug, signature_count) VALUES (${organization}, ${slug}, ${count}) RETURNING id`,
            )
          )[0].id
        const citizen = async (name: string) =>
          (
            await rows(
              sql`INSERT INTO citizens (email, pseudo) VALUES (${`${name}-${run}@example.com`}, ${name}) RETURNING id`,
            )
          )[0].id
        const sign = async (petitionId: number, citizenId: number) =>
          (
            await rows(
              sql`INSERT INTO petition_signatures (petition_id, citizen_id) VALUES (${petitionId}, ${citizenId}) RETURNING id`,
            )
          )[0].id

        await tx.execute(sql`DROP INDEX petition_citizen_idx`)
        const duplicated = await petition(`dup-${run}`, 6)
        // A counter that is off for another reason is not this migration's business.
        const untouched = await petition(`clean-${run}`, 42)
        const [a, b] = [await citizen('mig-a'), await citizen('mig-b')]
        const kept = [
          await sign(duplicated, a),
          await sign(duplicated, b),
          await sign(untouched, a),
        ]
        await sign(duplicated, a)
        await sign(duplicated, a)

        const warn = vi.spyOn(payload.logger, 'warn')
        await up({ db: tx, payload } as Parameters<typeof up>[0])
        expect(warn).toHaveBeenCalledWith('Deleted 2 duplicate petition signatures')

        const left = await rows(
          sql`SELECT id FROM petition_signatures WHERE petition_id IN (${duplicated}, ${untouched}) ORDER BY id`,
        )
        expect(left.map((row) => row.id)).toEqual(kept)
        const counts = await rows(
          sql`SELECT signature_count FROM petitions WHERE id IN (${duplicated}, ${untouched}) ORDER BY id`,
        )
        expect(counts.map((row) => Number(row.signature_count))).toEqual([2, 42])

        throw rollback
      }),
    ).rejects.toBe(rollback)
  })
})
