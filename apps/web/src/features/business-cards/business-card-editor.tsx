'use client';

import {
  BADGE_COLORS,
  BADGE_PATTERNS,
  BUSINESS_CARD_LIMITS,
  BUSINESS_CARD_QR,
  BUSINESS_CARD_TEMPLATES,
  type BusinessCardContent,
  type BusinessCardResponse,
  type BusinessCardTemplate,
  ERROR_CODES,
} from '@opportinities/shared';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Check,
  CircleAlert,
  CloudCheck,
  Contact,
  Eye,
  Globe,
  ImagePlus,
  ImageUp,
  LayoutTemplate,
  LoaderCircle,
  Mail,
  MapPin,
  MessageSquareText,
  Palette,
  PencilLine,
  Phone,
  QrCode as QrIcon,
  RotateCw,
  Smartphone,
  Tag,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Dialog } from '@/components/ui/dialog';
import { FieldHint, FieldLabel, FormField } from '@/components/ui/form-field';
import { toast } from '@/components/ui/toast';
import { useRouter } from '@/i18n/navigation';
import { api, apiUpload } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/cn';
import { Section } from '@/features/studio/form-section';
import { BusinessCardExportButton, BusinessCardExports } from './business-card-export';
import { BusinessCardView } from './business-card-view';

const AUTOSAVE_DELAY_MS = 1_000;
type Issue = 'email' | 'phone' | 'website' | 'maxLength';
type SaveState = 'saved' | 'dirty' | 'saving' | 'invalid' | 'conflict' | 'error';

/** Contrôles du navigateur, identiques à ceux de l'API (un champ vide est accepté). */
export function validateBusinessCard(content: BusinessCardContent): Record<string, Issue> {
  const issues: Record<string, Issue> = {};
  const S = BUSINESS_CARD_LIMITS.shortText;
  const check = (path: string, value: string, issue: Issue, pattern: RegExp) => {
    if (value.trim() && !pattern.test(value.trim())) issues[path] = issue;
  };
  for (const [path, value] of [
    ['person.fullName', content.person.fullName],
    ['person.jobTitle', content.person.jobTitle],
    ['company.name', content.company.name],
    ['company.tagline', content.company.tagline],
  ] as const) {
    if (value.trim().length > S) issues[path] = 'maxLength';
  }
  if (content.contact.address.trim().length > BUSINESS_CARD_LIMITS.addressMax) {
    issues['contact.address'] = 'maxLength';
  }
  if (content.backNote.trim().length > BUSINESS_CARD_LIMITS.backNoteMax)
    issues.backNote = 'maxLength';
  check('contact.phone', content.contact.phone, 'phone', BADGE_PATTERNS.phone);
  check('contact.mobile', content.contact.mobile, 'phone', BADGE_PATTERNS.phone);
  check('contact.email', content.contact.email, 'email', BADGE_PATTERNS.email);
  check('contact.website', content.contact.website, 'website', BADGE_PATTERNS.website);
  return issues;
}

/**
 * Éditeur d'une carte de visite : formulaire à gauche, aperçu recto et verso à droite (onglets
 * sur mobile), enregistrement automatique avec la version lue.
 */
export function BusinessCardEditor({ initial }: { initial: BusinessCardResponse }) {
  const t = useTranslations('businessCards.editor');
  const tRoot = useTranslations('businessCards');
  const router = useRouter();
  const [card, setCard] = useState(initial);
  const [draft, setDraft] = useState({
    title: initial.title,
    templateKey: initial.templateKey,
    content: initial.content,
  });
  const [revision, setRevision] = useState(0);
  const [savedRevision, setSavedRevision] = useState(0);
  const [outcome, setOutcome] = useState<'ok' | 'invalid' | 'conflict' | 'error'>('ok');
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<'form' | 'preview'>('form');
  const [deleting, setDeleting] = useState<'closed' | 'open' | 'pending'>('closed');
  const [logoBusy, setLogoBusy] = useState(false);
  const version = useRef(initial.version);
  const logoInput = useRef<HTMLInputElement>(null);

  const issues = useMemo(() => validateBusinessCard(draft.content), [draft.content]);
  const invalid = Object.keys(issues).length > 0;
  const pending = revision !== savedRevision;
  const state: SaveState =
    outcome === 'conflict'
      ? 'conflict'
      : saving
        ? 'saving'
        : invalid
          ? 'invalid'
          : pending
            ? outcome === 'error'
              ? 'error'
              : 'dirty'
            : 'saved';

  const update = useCallback((patch: Partial<typeof draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setRevision((current) => current + 1);
  }, []);
  const setPart = <K extends 'person' | 'company' | 'contact'>(
    key: K,
    patch: Partial<BusinessCardContent[K]>,
  ) => update({ content: { ...draft.content, [key]: { ...draft.content[key], ...patch } } });

  const save = useCallback(
    async (target: number, snapshot: typeof draft) => {
      setSaving(true);
      try {
        const saved = await api.patch<BusinessCardResponse>(`/me/business-cards/${initial.id}`, {
          version: version.current,
          title: snapshot.title.trim() || initial.title,
          templateKey: snapshot.templateKey,
          content: snapshot.content,
        });
        version.current = saved.version;
        setCard((current) => ({ ...saved, logo: current.logo }));
        setSavedRevision(target);
        setOutcome('ok');
      } catch (caught) {
        if (
          caught instanceof ApiError &&
          caught.code === ERROR_CODES.BUSINESS_CARD_VERSION_CONFLICT
        ) {
          setOutcome('conflict');
        } else if (caught instanceof ApiError && caught.code === ERROR_CODES.VALIDATION_FAILED) {
          setOutcome('invalid');
        } else {
          setOutcome('error');
        }
      } finally {
        setSaving(false);
      }
    },
    [initial.id, initial.title],
  );

  useEffect(() => {
    if (outcome === 'conflict' || saving || invalid || !pending) return undefined;
    const timer = window.setTimeout(() => void save(revision, draft), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draft, invalid, outcome, pending, revision, save, saving]);

  useEffect(() => {
    if (!pending) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    setLogoBusy(true);
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const next = await apiUpload<BusinessCardResponse>(
        `/me/business-cards/${card.id}/logo`,
        form,
      );
      setCard((current) => ({ ...current, logo: next.logo }));
    } catch {
      toast.error(t('logoError'));
    } finally {
      setLogoBusy(false);
    }
  }

  async function removeLogo() {
    setLogoBusy(true);
    try {
      const next = await api.delete<BusinessCardResponse>(`/me/business-cards/${card.id}/logo`);
      setCard((current) => ({ ...current, logo: next.logo }));
    } catch {
      toast.error(t('logoError'));
    } finally {
      setLogoBusy(false);
    }
  }

  async function remove() {
    setDeleting('pending');
    try {
      await api.delete(`/me/business-cards/${card.id}`);
      router.push('/dashboard/business-cards');
    } catch {
      toast.error(t('deleteError'));
      setDeleting('open');
    }
  }

  const error = (path: string) => (issues[path] ? t(`errors.${issues[path]}`) : null);
  const optional = t('optional');
  const { person, company, contact } = draft.content;
  const S = BUSINESS_CARD_LIMITS.shortText;
  const logoUrl = card.logo
    ? `/api/v1/me/business-cards/${card.id}/logo?v=${encodeURIComponent(card.logo.version)}`
    : undefined;
  const viewProps = {
    template: draft.templateKey,
    content: draft.content,
    logo: logoUrl,
    labels: {
      namePlaceholder: tRoot('card.namePlaceholder'),
      companyPlaceholder: tRoot('card.companyPlaceholder'),
    },
  };
  const status = {
    saved: { icon: CloudCheck, text: t('saved'), tone: 'text-success' },
    saving: { icon: LoaderCircle, text: t('saving'), tone: 'text-fg-muted' },
    dirty: { icon: PencilLine, text: t('unsaved'), tone: 'text-fg-muted' },
    invalid: { icon: CircleAlert, text: t('invalid'), tone: 'text-warning' },
    error: { icon: CircleAlert, text: t('unsaved'), tone: 'text-danger' },
    conflict: { icon: CircleAlert, text: t('conflict'), tone: 'text-danger' },
  }[state];
  const StatusIcon = status.icon;

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <ButtonLink href="/dashboard/business-cards" variant="link" size="sm" icon={ArrowLeft}>
            {t('backToList')}
          </ButtonLink>
          <h1 className="truncate text-xl font-bold tracking-[-0.02em] text-fg">
            {draft.title || tRoot('title')}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p
            role="status"
            aria-live="polite"
            className={cn(
              'flex items-center gap-1.5 text-sm font-medium sm:text-[13px]',
              status.tone,
            )}
          >
            <StatusIcon
              className={cn('size-4', state === 'saving' && 'animate-spin')}
              aria-hidden="true"
            />
            {status.text}
          </p>
          {outcome === 'conflict' && (
            <Button
              variant="secondary"
              size="sm"
              icon={RotateCw}
              onClick={() => window.location.reload()}
            >
              {t('reload')}
            </Button>
          )}
          <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleting('open')}>
            {t('delete')}
          </Button>
          <BusinessCardExportButton card={card} ready={state === 'saved'} onExported={setCard} />
        </div>
      </div>

      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1 lg:hidden">
        {(['form', 'preview'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={view === tab}
            onClick={() => setView(tab)}
            className={cn(
              'flex h-10 items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors',
              view === tab ? 'bg-surface text-fg shadow-xs' : 'text-fg-muted hover:text-fg',
            )}
          >
            {tab === 'form' ? (
              <PencilLine className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
            {t(tab)}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className={cn('grid gap-4', view === 'preview' && 'max-lg:hidden')}>
          <Section icon={UserRound} title={t('sections.person')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('fields.fullName.label')}
                name="person.fullName"
                icon={UserRound}
                placeholder={t('fields.fullName.placeholder')}
                maxLength={S}
                value={person.fullName}
                onChange={(e) => setPart('person', { fullName: e.target.value })}
                error={error('person.fullName')}
              />
              <FormField
                label={t('fields.jobTitle.label')}
                name="person.jobTitle"
                icon={Briefcase}
                placeholder={t('fields.jobTitle.placeholder')}
                optionalLabel={optional}
                maxLength={S}
                value={person.jobTitle}
                onChange={(e) => setPart('person', { jobTitle: e.target.value })}
                error={error('person.jobTitle')}
              />
            </div>
          </Section>

          <Section icon={Building2} title={t('sections.company')} hint={t('sections.companyHint')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('fields.companyName.label')}
                name="company.name"
                icon={Building2}
                placeholder={t('fields.companyName.placeholder')}
                maxLength={S}
                value={company.name}
                onChange={(e) => setPart('company', { name: e.target.value })}
                error={error('company.name')}
              />
              <FormField
                label={t('fields.companyTagline.label')}
                name="company.tagline"
                icon={Tag}
                placeholder={t('fields.companyTagline.placeholder')}
                optionalLabel={optional}
                maxLength={S}
                value={company.tagline}
                onChange={(e) => setPart('company', { tagline: e.target.value })}
                error={error('company.tagline')}
              />
            </div>
            <div className="grid gap-2">
              <FieldLabel>{t('logo')}</FieldLabel>
              <div className="flex flex-wrap items-center gap-3">
                <div className="grid h-14 w-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-surface-2 p-1.5">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- image privée servie par l'API
                    <img src={logoUrl} alt="" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <ImageUp className="size-5 text-fg-subtle" aria-hidden="true" />
                  )}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={ImagePlus}
                  loading={logoBusy}
                  onClick={() => logoInput.current?.click()}
                >
                  {card.logo ? t('replaceLogo') : t('addLogo')}
                </Button>
                {card.logo && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    disabled={logoBusy}
                    onClick={() => void removeLogo()}
                  >
                    {t('removeLogo')}
                  </Button>
                )}
              </div>
              <FieldHint>{t('logoHint')}</FieldHint>
              <input
                ref={logoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  void uploadLogo(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </div>
          </Section>

          <Section icon={Contact} title={t('sections.contact')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('fields.phone.label')}
                name="contact.phone"
                type="tel"
                icon={Phone}
                placeholder={t('fields.phone.placeholder')}
                optionalLabel={optional}
                maxLength={25}
                value={contact.phone}
                onChange={(e) => setPart('contact', { phone: e.target.value })}
                error={error('contact.phone')}
              />
              <FormField
                label={t('fields.mobile.label')}
                name="contact.mobile"
                type="tel"
                icon={Smartphone}
                placeholder={t('fields.mobile.placeholder')}
                optionalLabel={optional}
                maxLength={25}
                value={contact.mobile}
                onChange={(e) => setPart('contact', { mobile: e.target.value })}
                error={error('contact.mobile')}
              />
              <FormField
                label={t('fields.email.label')}
                name="contact.email"
                type="email"
                icon={Mail}
                placeholder={t('fields.email.placeholder')}
                optionalLabel={optional}
                maxLength={S}
                value={contact.email}
                onChange={(e) => setPart('contact', { email: e.target.value })}
                error={error('contact.email')}
              />
              <FormField
                label={t('fields.website.label')}
                name="contact.website"
                type="url"
                icon={Globe}
                placeholder={t('fields.website.placeholder')}
                optionalLabel={optional}
                maxLength={120}
                value={contact.website}
                onChange={(e) => setPart('contact', { website: e.target.value })}
                error={error('contact.website')}
              />
            </div>
            <FormField
              label={t('fields.address.label')}
              name="contact.address"
              icon={MapPin}
              placeholder={t('fields.address.placeholder')}
              optionalLabel={optional}
              maxLength={BUSINESS_CARD_LIMITS.addressMax}
              value={contact.address}
              onChange={(e) => setPart('contact', { address: e.target.value })}
              error={error('contact.address')}
            />
          </Section>

          <Section icon={QrIcon} title={t('sections.back')}>
            <FormField
              label={t('fields.backNote.label')}
              name="backNote"
              icon={MessageSquareText}
              placeholder={t('fields.backNote.placeholder')}
              optionalLabel={optional}
              maxLength={BUSINESS_CARD_LIMITS.backNoteMax}
              value={draft.content.backNote}
              onChange={(e) => update({ content: { ...draft.content, backNote: e.target.value } })}
              error={error('backNote')}
            />
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold text-fg sm:text-[13px]">
                {t('fields.qr')}
              </legend>
              <div
                role="radiogroup"
                aria-label={t('fields.qr')}
                className="grid gap-2 sm:grid-cols-3"
              >
                {BUSINESS_CARD_QR.map((option) => {
                  const active = draft.content.qr === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => update({ content: { ...draft.content, qr: option } })}
                      className={cn(
                        'rounded-lg border p-3 text-left transition-colors',
                        active
                          ? 'border-primary bg-primary-soft ring-1 ring-primary'
                          : 'border-line hover:border-line-strong',
                      )}
                    >
                      <span
                        className={cn(
                          'block text-sm font-semibold sm:text-[13px]',
                          active ? 'text-brand' : 'text-fg',
                        )}
                      >
                        {t(`qr.${option}`)}
                      </span>
                      <span className="mt-0.5 block text-xs text-fg-muted">
                        {t(`qr.${option}Hint`)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </Section>

          <Section icon={Palette} title={t('sections.appearance')}>
            <FormField
              label={tRoot('fields.title.label')}
              name="title"
              icon={Contact}
              placeholder={tRoot('fields.title.placeholder')}
              maxLength={BUSINESS_CARD_LIMITS.titleMax}
              value={draft.title}
              onChange={(e) => update({ title: e.target.value })}
            />
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold text-fg sm:text-[13px]">
                {t('fields.template')}
              </legend>
              <div
                role="radiogroup"
                aria-label={t('fields.template')}
                className="grid grid-cols-2 gap-2"
              >
                {BUSINESS_CARD_TEMPLATES.map((template: BusinessCardTemplate) => {
                  const active = draft.templateKey === template;
                  return (
                    <button
                      key={template}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => update({ templateKey: template })}
                      className={cn(
                        'grid gap-2 rounded-lg border p-2 text-left text-[13px] font-medium transition-colors',
                        active
                          ? 'border-primary bg-primary-soft text-brand ring-1 ring-primary'
                          : 'border-line text-fg-muted hover:border-line-strong hover:text-fg',
                      )}
                    >
                      <BusinessCardView
                        {...viewProps}
                        template={template}
                        side="front"
                        className="pointer-events-none"
                      />
                      <span className="flex items-center gap-1.5">
                        <LayoutTemplate className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t(`templates.${template}`)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold text-fg sm:text-[13px]">
                {t('fields.color')}
              </legend>
              <div className="flex flex-wrap items-center gap-2">
                {BADGE_COLORS.map((color) => {
                  const active = draft.content.accentColor === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-label={color}
                      aria-pressed={active}
                      onClick={() => update({ content: { ...draft.content, accentColor: color } })}
                      className={cn(
                        'grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-surface transition-shadow',
                        active ? 'ring-2 ring-primary' : 'ring-1 ring-line hover:ring-line-strong',
                      )}
                      style={{ backgroundColor: color }}
                    >
                      {active && <Check className="size-4 text-white" aria-hidden="true" />}
                    </button>
                  );
                })}
                <label className="flex h-9 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-[13px] text-fg-muted hover:border-line-strong">
                  <Palette className="size-4" aria-hidden="true" />
                  {t('fields.colorCustom')}
                  <input
                    type="color"
                    value={draft.content.accentColor}
                    onChange={(e) =>
                      update({ content: { ...draft.content, accentColor: e.target.value } })
                    }
                    className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            </fieldset>
          </Section>
        </div>

        <aside
          aria-label={t('preview')}
          className={cn(
            'mx-auto grid w-full max-w-[30rem] gap-4 lg:sticky lg:top-20 lg:max-w-none',
            view === 'form' && 'max-lg:hidden',
          )}
        >
          {(['front', 'back'] as const).map((side) => (
            <figure key={side} className="grid gap-2">
              <figcaption className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                {t(side)}
              </figcaption>
              <BusinessCardView
                {...viewProps}
                side={side}
                watermark={t('watermark')}
                className="drop-shadow-md"
              />
            </figure>
          ))}
          <p className="text-xs text-fg-subtle">{t('previewHint')}</p>
          <BusinessCardExports card={card} />
        </aside>
      </div>

      <Dialog
        open={deleting !== 'closed'}
        onClose={() => deleting !== 'pending' && setDeleting('closed')}
        title={t('deleteTitle')}
        description={t('deleteBody')}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              icon={X}
              disabled={deleting === 'pending'}
              onClick={() => setDeleting('closed')}
            >
              {tRoot('cancel')}
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              loading={deleting === 'pending'}
              onClick={() => void remove()}
            >
              {t('deleteConfirm')}
            </Button>
          </>
        }
      />
    </div>
  );
}
