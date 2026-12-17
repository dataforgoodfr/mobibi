import Link from 'next/link'

import { InitialsAvatar } from '@/components/brand/avatar'
import { Button } from '@/components/ui/button'
import type { Locale } from '@/lib/locale'
import type { Campaigner } from '@/payload-types'

/** `TopNav` counterpart to `CitizenMenu` for a signed-in campaigner: name, dashboard link, logout. */
export function CampaignerMenu({ campaigner, lang }: { campaigner: Campaigner; lang: Locale }) {
  const name = campaigner.name || campaigner.email

  return (
    <div className="flex items-center gap-2.5">
      <InitialsAvatar name={name} size={30} />
      <Link href={`/${lang}/dashboard`} className="text-sm font-extrabold text-ink hover:underline">
        {name}
      </Link>
      <form method="post" action="/api/campaigners/session/logout">
        <Button type="submit" variant="ghost" size="sm">
          Se déconnecter
        </Button>
      </form>
    </div>
  )
}
