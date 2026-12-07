import { ArrowRight, IdCard, UserRound } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/feedback';
import { CreateBadgeButton } from '@/features/badges/create-badge';
import { getBadges } from '@/lib/api/server';
import { requireUser } from '@/lib/auth-guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('badges');
  return { title: t('title') };
}

/** Badges professionnels de l'utilisateur et création d'un nouveau badge. */
export default async function BadgesPage() {
  await requireUser();
  const [t, tErrors, format, badges] = await Promise.all([
    getTranslations('badges'),
    getTranslations('errors'),
    getFormatter(),
    getBadges(),
  ]);

  return (
    <div className="grid gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-fg sm:text-[28px]">
            {t('title')}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-fg-muted">{t('intro')}</p>
        </div>
        {badges && badges.length > 0 && <CreateBadgeButton />}
      </div>

      {badges === null ? (
        <Alert tone="error">{tErrors('SERVICE_UNAVAILABLE')}</Alert>
      ) : badges.length === 0 ? (
        <EmptyState
          icon={IdCard}
          title={t('empty')}
          description={t('emptyBody')}
          className="bg-surface py-14"
          action={<CreateBadgeButton />}
        />
      ) : (
        <ul className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2">
          {badges.map((badge) => (
            <li
              key={badge.id}
              className="lift flex items-center gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-brand">
                {badge.hasPhoto ? (
                  <UserRound className="size-5" aria-hidden="true" />
                ) : (
                  <IdCard className="size-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-fg">{badge.title}</p>
                <p className="truncate text-sm text-fg-muted sm:text-[13px]">
                  {[badge.holderName || t('noHolder'), badge.companyName]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="mt-0.5 text-xs text-fg-subtle">
                  {t('updated', {
                    date: format.dateTime(new Date(badge.updatedAt), { dateStyle: 'medium' }),
                  })}
                </p>
              </div>
              <ButtonLink
                href={`/dashboard/badges/${badge.id}`}
                variant="secondary"
                size="sm"
                trailingIcon={ArrowRight}
              >
                {t('open')}
              </ButtonLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
