import { InitialsAvatar } from '@/components/brand/avatar'
import { Display } from '@/components/brand/display'
import { OrganizationMark } from '@/components/brand/organization-mark'
import type { OrganizationSummary } from '@/lib/organizations'

export function OrganizationHeader({ organization }: { organization: OrganizationSummary }) {
  return (
    <section className="mx-auto max-w-[var(--container-max)] px-6 pt-8">
      <div className="flex items-center gap-4">
        {organization.logoUrl ? (
          <OrganizationMark organization={organization} className="h-16 max-w-60" />
        ) : (
          <InitialsAvatar
            name={organization.shortName || organization.name}
            size={64}
            ring={organization.color ?? 'var(--accent)'}
            filled
          />
        )}
        <Display as="h1">{organization.name}</Display>
      </div>
      {organization.description && (
        <p className="mt-4 max-w-[640px] text-base leading-relaxed text-gray">
          {organization.description}
        </p>
      )}
    </section>
  )
}
