import {
  BADGE_CATEGORY_COLORS,
  BADGE_PATTERNS,
  type BadgeVerificationStatus,
} from '@opportinities/shared';
import {
  CalendarCheck,
  CalendarX,
  Info,
  type LucideIcon,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  ShieldX,
  UserRound,
} from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { getBadgeVerification } from '@/lib/api/server';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('badges.verify');
  // Page personnelle : jamais indexée ni suivie par les moteurs.
  return { title: t('title'), robots: { index: false, follow: false } };
}

const STATUS: Record<BadgeVerificationStatus | 'unknown', { icon: LucideIcon; tone: string }> = {
  valid: { icon: ShieldCheck, tone: 'border-success/40 bg-success-soft text-success' },
  expired: { icon: ShieldAlert, tone: 'border-warning/40 bg-warning-soft text-warning' },
  revoked: { icon: ShieldX, tone: 'border-danger/40 bg-danger-soft text-danger' },
  unknown: { icon: ShieldQuestion, tone: 'border-line bg-surface-2 text-fg-muted' },
};

/** Date « AAAA-MM-JJ » lue sans fuseau horaire. */
function calendarDate(value: string): Date | null {
  if (!BADGE_PATTERNS.date.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day, 12));
}

/**
 * Page publique ouverte par le code QR du badge : elle dit si le badge est valable et montre le
 * strict nécessaire pour reconnaître son titulaire. Aucun contact ni identifiant interne.
 */
export default async function BadgeVerificationPage({ params }: Props) {
  const { token } = await params;
  const [t, tCard, format] = await Promise.all([
    getTranslations('badges.verify'),
    getTranslations('badges.card'),
    getFormatter(),
  ]);
  const result = /^[A-Za-z0-9_-]{20,64}$/.test(token)
    ? await getBadgeVerification(token)
    : 'unknown';
  const now = format.dateTime(new Date(), { dateStyle: 'long', timeStyle: 'short' });

  if (result === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <Alert tone="error">{t('unavailable')}</Alert>
      </div>
    );
  }
  const status = result === 'unknown' ? 'unknown' : result.status;
  const { icon: StatusIcon, tone } = STATUS[status];
  const day = (value: string) =>
    format.dateTime(calendarDate(value) ?? new Date(value), { dateStyle: 'long', timeZone: 'UTC' });

  return (
    <div className="mx-auto grid max-w-xl gap-6 px-4 py-10 sm:px-6 sm:py-14">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-fg sm:text-[28px]">
          {t('title')}
        </h1>
        <p className="mt-1.5 text-sm text-fg-muted">{t('intro')}</p>
      </div>

      <div className={cn('flex items-start gap-3 rounded-xl border p-4', tone)} role="status">
        <StatusIcon className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-base font-bold">{t(`status.${status}.title`)}</p>
          <p className="mt-0.5 text-sm text-fg-muted">{t(`status.${status}.body`)}</p>
        </div>
      </div>

      {result !== 'unknown' && (
        <section
          aria-label={t('holder')}
          className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs"
        >
          <div className="flex gap-4 p-5">
            <div className="grid aspect-[3/4] w-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-surface-2 text-fg-subtle">
              {result.hasPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element -- photo servie par l'API, sans cache
                <img
                  src={`/api/v1/badges/verify/${token}/photo`}
                  alt={t('photoAlt', { name: result.holderName })}
                  className="size-full object-cover"
                />
              ) : (
                <UserRound className="size-8" aria-hidden="true" />
              )}
            </div>
            <dl className="grid min-w-0 flex-1 content-start gap-2 text-sm">
              <div>
                <dt className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                  {tCard('fullName')}
                </dt>
                <dd className="text-base font-bold break-words text-fg uppercase">
                  {result.holderName}
                </dd>
              </div>
              {result.jobTitle && (
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                    {tCard('jobTitle')}
                  </dt>
                  <dd className="font-medium text-fg">{result.jobTitle}</dd>
                </div>
              )}
              {result.companyName && (
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                    {tCard('companyContact')}
                  </dt>
                  <dd className="font-medium text-fg">{result.companyName}</dd>
                </div>
              )}
            </dl>
          </div>
          <div
            className="py-2 text-center text-sm font-extrabold tracking-[0.3em] text-white uppercase"
            style={{ backgroundColor: BADGE_CATEGORY_COLORS[result.category] }}
          >
            {tCard(`category.${result.category}`)}
          </div>
          <dl className="grid gap-3 border-t border-line p-5 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <CalendarCheck className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <div>
                <dt className="text-fg-subtle">{t('issuedAt')}</dt>
                <dd className="font-medium text-fg">{day(result.issuedAt)}</dd>
              </div>
            </div>
            {result.validUntil && (
              <div className="flex items-start gap-2">
                <CalendarX className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                <div>
                  <dt className="text-fg-subtle">{tCard('validUntil')}</dt>
                  <dd className="font-medium text-fg">{day(result.validUntil)}</dd>
                </div>
              </div>
            )}
            {result.revokedAt && (
              <div className="flex items-start gap-2">
                <ShieldX className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                <div>
                  <dt className="text-fg-subtle">{t('revokedAt')}</dt>
                  <dd className="font-medium text-fg">{day(result.revokedAt)}</dd>
                </div>
              </div>
            )}
          </dl>
        </section>
      )}

      <p className="flex items-start gap-2 text-xs text-fg-subtle">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          {result !== 'unknown' && `${t('disclaimer')} `}
          {t('checkedAt', { date: now })}
        </span>
      </p>
    </div>
  );
}
