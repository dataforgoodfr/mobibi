'use client'

import { X } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

// A `Map`, not an object: the key comes from the URL, and `__proto__` must miss.
const MESSAGES = new Map([
  ['expired', "Ce lien n'est plus valide. Recommence pour en recevoir un nouveau."],
  ['closed', "Cette campagne est fermée, ta participation n'a pas été enregistrée."],
])

/** Says why a magic link did not do what it promised (`?magicLink=…`). */
export function MagicLinkNotice() {
  const params = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  // Read once: the flag is stripped from the URL below, the message must stay.
  const [message, setMessage] = useState(() => MESSAGES.get(params.get('magicLink') ?? ''))

  // So a reload or a shared link does not show it again.
  useEffect(() => {
    if (!params.has('magicLink')) return
    const rest = new URLSearchParams(params)
    rest.delete('magicLink')
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false })
  }, [params, pathname, router])

  if (!message) return null

  return (
    <div
      role="alert"
      className="border-b-[length:var(--bd-w)] border-ink bg-accent-2 text-sm font-extrabold"
    >
      <div className="mx-auto flex max-w-[var(--container-max)] items-center justify-between gap-4 px-6 py-3">
        <p>{message}</p>
        <button
          type="button"
          aria-label="Fermer"
          onClick={() => setMessage('')}
          className="cursor-pointer rounded-full p-1 hover:bg-ink-12"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  )
}
