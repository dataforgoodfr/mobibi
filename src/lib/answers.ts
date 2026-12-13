export type Answer = { label: string; value?: string }

/**
 * Turns the client's answers into the snapshot stored with a signature or a
 * submission. The client only ever sends `{ index, value }` — the label is
 * looked up in the campaign's own field definitions, in the locale it was asked
 * in. So the stored label is guaranteed to be the one actually shown
 * (CLAUDE.md's « Snapshot, don't reference »), and a client cannot invent labels
 * for a row admins will read.
 *
 * `index` is the position in the RAW field array — the same convention
 * `resolveAdditionalFields` (`src/lib/campaigns.ts`) and `resolveTarget`
 * (`src/lib/resolveTarget.ts`) emit when they build the forms. They have to agree.
 */
export const snapshotAnswers = (
  fields: { label?: string | null }[] | null | undefined,
  raw: unknown,
): Answer[] | undefined => {
  if (!Array.isArray(raw)) return undefined

  const answers = raw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const { index, value } = entry as Record<string, unknown>
    const label = fields?.[Number(index)]?.label
    if (!label || typeof value !== 'string' || !value.trim()) return []
    return [{ label, value: value.trim() }]
  })

  return answers.length > 0 ? answers : undefined
}

/** Revalidates a stored snapshot: `magic-links.intent.payload` is `json`, so `unknown`. */
export const readAnswers = (raw: unknown): Answer[] | undefined =>
  Array.isArray(raw)
    ? raw.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return []
        const { label, value } = entry as Record<string, unknown>
        if (typeof label !== 'string') return []
        return [{ label, value: typeof value === 'string' ? value : undefined }]
      })
    : undefined
