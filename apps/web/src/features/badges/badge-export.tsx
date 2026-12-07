'use client';

import {
  BADGE_PRINT_FORMATS,
  type BadgeExportResponse,
  type BadgePrintFormat,
  type BadgeResponse,
} from '@opportinities/shared';
import {
  Coins,
  Download,
  ExternalLink,
  FileDown,
  History,
  IdCard,
  type LucideIcon,
  Printer,
  ShieldCheck,
  ShieldX,
  X,
} from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/form-field';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api/client';
import { useFormErrors } from '@/lib/use-form-errors';
import { cn } from '@/lib/cn';
import { randomUuid } from '@/lib/uuid';

const FORMAT_ICON: Record<BadgePrintFormat, LucideIcon> = { card: IdCard, a4: Printer };

/** Ouvre le PDF par un lien signé de courte durée. */
async function openDownload(badgeId: string, exportId: string) {
  const { url } = await api.get<{ url: string }>(
    `/me/badges/${badgeId}/exports/${exportId}/download`,
  );
  window.location.assign(url);
}

/**
 * Export PDF (recto et verso au format carte) : prix et solde affichés avant tout débit,
 * déclaration d'autorisation obligatoire, ré-exports gratuits pendant la période ouverte.
 * L'export n'est proposé qu'une fois toutes les modifications enregistrées.
 */
export function BadgeExportButton({
  badge,
  ready,
  onExported,
}: {
  badge: BadgeResponse;
  /** Modifications enregistrées et formulaire valide. */
  ready: boolean;
  onExported: (badge: BadgeResponse) => void;
}) {
  const t = useTranslations('badges.export');
  const format = useFormatter();
  const { fromApiError } = useFormErrors();
  const [open, setOpen] = useState(false);
  const [declared, setDeclared] = useState(false);
  const [printFormat, setPrintFormat] = useState<BadgePrintFormat>('card');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Une clé par ouverture : un double clic ne débite jamais deux fois. */
  const key = useRef(randomUuid());

  const covered = badge.coveredUntil !== null;
  const priceMissing = badge.cost === null && !covered;
  const short = !covered && badge.cost !== null && badge.balance < badge.cost;
  const revoked = badge.revokedAt !== null;

  function show() {
    key.current = randomUuid();
    setDeclared(false);
    setError(null);
    setOpen(true);
  }

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const result = await api.post<BadgeExportResponse>(`/me/badges/${badge.id}/exports`, {
        idempotencyKey: key.current,
        format: printFormat,
        declarationAccepted: true,
      });
      onExported(result.badge);
      setOpen(false);
      toast.success(t('done'));
      await openDownload(badge.id, result.id);
    } catch (caught) {
      setError(fromApiError(caught).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button icon={FileDown} onClick={show} disabled={!ready || revoked}>
        {t('button')}
      </Button>
      <Dialog
        open={open}
        onClose={() => !pending && setOpen(false)}
        title={t('title')}
        description={t('intro')}
        footer={
          <>
            <Button variant="secondary" icon={X} disabled={pending} onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              icon={FileDown}
              loading={pending}
              disabled={!declared || priceMissing || short}
              onClick={() => void submit()}
            >
              {covered
                ? t('submitFree')
                : badge.cost === null
                  ? t('button')
                  : t('submit', { credits: badge.cost })}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {priceMissing ? (
            <Alert tone="warning">{t('priceMissing')}</Alert>
          ) : covered ? (
            <Alert tone="success">
              {t('covered', {
                date: format.dateTime(new Date(badge.coveredUntil!), { dateStyle: 'long' }),
              })}
            </Alert>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm">
              <span className="flex items-center gap-2 font-semibold text-fg">
                <Coins className="size-4 text-brand" aria-hidden="true" />
                {t('cost', { credits: badge.cost ?? 0 })}
              </span>
              <span className="text-fg-muted">{t('balance', { credits: badge.balance })}</span>
              {badge.reexportWindowDays > 0 && (
                <span className="w-full text-xs text-fg-subtle">
                  {t('window', { days: badge.reexportWindowDays })}
                </span>
              )}
            </div>
          )}
          {short && (
            <Alert tone="warning">
              <span className="flex flex-wrap items-center gap-2">
                {t('short')}
                <ButtonLink href="/dashboard/credits" variant="link" size="sm" icon={Coins}>
                  {t('buyCredits')}
                </ButtonLink>
              </span>
            </Alert>
          )}
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-semibold text-fg">{t('formatLabel')}</legend>
            <div
              role="radiogroup"
              aria-label={t('formatLabel')}
              className="grid gap-2 sm:grid-cols-2"
            >
              {BADGE_PRINT_FORMATS.map((option) => {
                const Icon = FORMAT_ICON[option];
                const active = printFormat === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      // Nouveau format : nouvel export (la clé d'un export ne vaut que pour lui).
                      key.current = randomUuid();
                      setPrintFormat(option);
                    }}
                    className={cn(
                      'flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors',
                      active
                        ? 'border-primary bg-primary-soft ring-1 ring-primary'
                        : 'border-line hover:border-line-strong',
                    )}
                  >
                    <Icon
                      className={cn(
                        'mt-0.5 size-5 shrink-0',
                        active ? 'text-brand' : 'text-fg-subtle',
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span
                        className={cn(
                          'block text-sm font-semibold',
                          active ? 'text-brand' : 'text-fg',
                        )}
                      >
                        {t(`format.${option}`)}
                      </span>
                      <span className="mt-0.5 block text-xs text-fg-muted">
                        {t(`format.${option}Hint`)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="rounded-lg border border-line p-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
              <ShieldCheck className="size-4 text-brand" aria-hidden="true" />
              {t('declarationTitle')}
            </p>
            <Checkbox
              label={t('declaration')}
              checked={declared}
              onChange={(event) => setDeclared(event.target.checked)}
            />
          </div>
          {error && <Alert tone="error">{error}</Alert>}
        </div>
      </Dialog>
    </>
  );
}

/** Exports déjà réalisés (re-téléchargement) et lien vers la page publique de vérification. */
export function BadgeExports({ badge, siteUrl }: { badge: BadgeResponse; siteUrl: string }) {
  const t = useTranslations('badges.export');
  const format = useFormatter();
  const [busy, setBusy] = useState<string | null>(null);
  const ready = badge.exports.filter((item) => item.status === 'ready');

  async function download(exportId: string) {
    setBusy(exportId);
    try {
      await openDownload(badge.id, exportId);
    } catch {
      toast.error(t('downloadError'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby="badge-exports"
      className="grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="badge-exports" className="flex items-center gap-2 text-sm font-semibold text-fg">
          <History className="size-4 text-brand" aria-hidden="true" />
          {t('history')}
        </h2>
        {badge.revokedAt ? (
          <Badge tone="danger" dot>
            {t('revoked')}
          </Badge>
        ) : badge.issued ? (
          <Badge tone="success" dot>
            {t('issued')}
          </Badge>
        ) : (
          <Badge tone="neutral">{t('notIssued')}</Badge>
        )}
      </div>
      {ready.length === 0 ? (
        <p className="text-[13px] text-fg-muted">{t('historyEmpty')}</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {ready.slice(0, 5).map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="font-medium text-fg">
                  {format.dateTime(new Date(item.createdAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </p>
                <p className="text-xs text-fg-subtle">
                  {t(`format.${item.format}`)} · {item.charged ? t('paid') : t('free')}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={Download}
                loading={busy === item.id}
                onClick={() => void download(item.id)}
              >
                {t('download')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {badge.issued && (
        <a
          href={`${siteUrl}${badge.verificationPath}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand hover:underline"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          {t('verificationLink')}
        </a>
      )}
    </section>
  );
}

/** Révocation définitive, après confirmation. */
export function RevokeBadgeButton({
  badge,
  onRevoked,
}: {
  badge: BadgeResponse;
  onRevoked: (badge: BadgeResponse) => void;
}) {
  const t = useTranslations('badges.export');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  if (!badge.issued || badge.revokedAt) return null;

  async function revoke() {
    setPending(true);
    try {
      onRevoked(await api.post<BadgeResponse>(`/me/badges/${badge.id}/revoke`));
      setOpen(false);
      toast.success(t('revokeDone'));
    } catch {
      toast.error(t('revokeError'));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" icon={ShieldX} onClick={() => setOpen(true)}>
        {t('revoke')}
      </Button>
      <Dialog
        open={open}
        onClose={() => !pending && setOpen(false)}
        title={t('revokeTitle')}
        description={t('revokeBody')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" icon={X} disabled={pending} onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="danger" icon={ShieldX} loading={pending} onClick={() => void revoke()}>
              {t('revokeConfirm')}
            </Button>
          </>
        }
      />
    </>
  );
}
