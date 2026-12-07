'use client';

import {
  BADGE_CATEGORIES,
  BADGE_CATEGORY_COLORS,
  BADGE_COLORS,
  BADGE_LIMITS,
  BADGE_TEMPLATES,
  type BadgeContent,
  type BadgeImageSlot,
  type BadgeResponse,
  type BadgeTemplate,
  ERROR_CODES,
  type Locale,
} from '@opportinities/shared';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarClock,
  Check,
  CircleAlert,
  CloudCheck,
  Eye,
  Globe,
  Hash,
  IdCard,
  Languages,
  LayoutTemplate,
  LoaderCircle,
  Mail,
  MapPin,
  MessageSquareText,
  Network,
  Palette,
  PencilLine,
  Phone,
  RotateCw,
  Tag,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog } from '@/components/ui/dialog';
import { FormSelect, TextAreaField } from '@/components/ui/form-controls';
import { Checkbox, FormField } from '@/components/ui/form-field';
import { toast } from '@/components/ui/toast';
import { useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { formatDateValue, today } from '@/lib/calendar';
import { cn } from '@/lib/cn';
import { Section } from '@/features/studio/form-section';
import { BadgeCard } from './badge-card';
import { BadgeExportButton, BadgeExports, RevokeBadgeButton } from './badge-export';
import { badgeImageUrl, BadgeLogoField, BadgePhotoField } from './badge-images';
import { type BadgeIssue, validateBadge } from './badge-validation';
import { type BadgeLabels } from './card-labels';

/** Délai sans frappe avant l'enregistrement automatique. */
const AUTOSAVE_DELAY_MS = 1_000;

type SaveState = 'saved' | 'dirty' | 'saving' | 'invalid' | 'conflict' | 'error';

interface Draft {
  title: string;
  language: Locale;
  templateKey: BadgeTemplate;
  content: BadgeContent;
}

function SaveIndicator({ state }: { state: SaveState }) {
  const t = useTranslations('badges.editor');
  const view = {
    saved: { icon: CloudCheck, text: t('saved'), tone: 'text-success' },
    saving: { icon: LoaderCircle, text: t('saving'), tone: 'text-fg-muted' },
    dirty: { icon: PencilLine, text: t('unsaved'), tone: 'text-fg-muted' },
    invalid: { icon: CircleAlert, text: t('invalid'), tone: 'text-warning' },
    error: { icon: CircleAlert, text: t('unsaved'), tone: 'text-danger' },
    conflict: { icon: CircleAlert, text: t('conflict'), tone: 'text-danger' },
  }[state];
  const Icon = view.icon;
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn('flex items-center gap-1.5 text-sm font-medium sm:text-[13px]', view.tone)}
    >
      <Icon className={cn('size-4', state === 'saving' && 'animate-spin')} aria-hidden="true" />
      <span className="truncate">{view.text}</span>
    </p>
  );
}

/**
 * Éditeur d'un badge : formulaire à gauche, aperçu recto et verso à droite (onglets sur mobile).
 * Enregistrement automatique avec la version lue : une modification faite dans un autre onglet
 * n'est jamais écrasée.
 */
export function BadgeEditor({
  initial,
  labels,
  siteUrl,
}: {
  initial: BadgeResponse;
  labels: Record<Locale, BadgeLabels>;
  siteUrl: string;
}) {
  const t = useTranslations('badges.editor');
  const tBadges = useTranslations('badges');
  const router = useRouter();
  const [badge, setBadge] = useState(initial);
  const [draft, setDraft] = useState<Draft>({
    title: initial.title,
    language: initial.language,
    templateKey: initial.templateKey,
    content: initial.content,
  });
  const [revision, setRevision] = useState(0);
  const [savedRevision, setSavedRevision] = useState(0);
  const [outcome, setOutcome] = useState<'ok' | 'invalid' | 'conflict' | 'error'>('ok');
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<'form' | 'preview'>('form');
  const [deleting, setDeleting] = useState<'closed' | 'open' | 'pending'>('closed');
  const version = useRef(initial.version);

  const issues = useMemo(() => validateBadge(draft.content), [draft.content]);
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

  const update = useCallback((patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setRevision((current) => current + 1);
  }, []);
  const setCompany = (patch: Partial<BadgeContent['company']>) =>
    update({ content: { ...draft.content, company: { ...draft.content.company, ...patch } } });
  const setHolder = (patch: Partial<BadgeContent['holder']>) =>
    update({ content: { ...draft.content, holder: { ...draft.content.holder, ...patch } } });
  const setContent = (patch: Partial<BadgeContent>) =>
    update({ content: { ...draft.content, ...patch } });

  const save = useCallback(
    async (target: number, snapshot: Draft) => {
      setSaving(true);
      try {
        const saved = await api.patch<BadgeResponse>(`/me/badges/${initial.id}`, {
          version: version.current,
          title: snapshot.title.trim() || initial.title,
          language: snapshot.language,
          templateKey: snapshot.templateKey,
          content: snapshot.content,
        });
        version.current = saved.version;
        setBadge((current) => ({ ...saved, images: current.images }));
        setSavedRevision(target);
        setOutcome('ok');
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === ERROR_CODES.BADGE_VERSION_CONFLICT) {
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

  // Une seule requête à la fois ; la dernière saisie l'emporte.
  useEffect(() => {
    if (outcome === 'conflict' || saving || invalid || !pending) return undefined;
    const timer = window.setTimeout(() => void save(revision, draft), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draft, invalid, outcome, pending, revision, save, saving]);

  // Avertit avant de quitter la page tant qu'une modification n'est pas enregistrée.
  useEffect(() => {
    if (!pending) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  async function remove() {
    setDeleting('pending');
    try {
      await api.delete(`/me/badges/${initial.id}`);
      router.push('/dashboard/badges');
    } catch {
      toast.error(t('deleteError'));
      setDeleting('open');
    }
  }

  const error = (path: string): string | null => {
    const issue: BadgeIssue | undefined = issues[path];
    return issue ? t(`errors.${issue}`) : null;
  };
  const optional = t('optional');
  const { company, holder } = draft.content;
  const S = BADGE_LIMITS.shortText;
  const images = Object.fromEntries(
    (Object.keys(badge.images) as BadgeImageSlot[])
      .filter((slot) => badge.images[slot])
      .map((slot) => [slot, badgeImageUrl(badge.id, slot, badge.images[slot]!.version)]),
  ) as Partial<Record<BadgeImageSlot, string>>;
  const cardProps = {
    template: draft.templateKey,
    language: draft.language,
    content: draft.content,
    labels: labels[draft.language],
    images,
    verificationUrl: `${siteUrl}${badge.verificationPath}`,
  };
  const onImage = (next: BadgeResponse) =>
    setBadge((current) => ({ ...current, images: next.images }));

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <ButtonLink href="/dashboard/badges" variant="link" size="sm" icon={ArrowLeft}>
            {t('backToList')}
          </ButtonLink>
          <h1 className="truncate text-xl font-bold tracking-[-0.02em] text-fg">
            {draft.title || tBadges('title')}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SaveIndicator state={state} />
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
          <RevokeBadgeButton badge={badge} onRevoked={setBadge} />
          <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleting('open')}>
            {t('delete')}
          </Button>
          <BadgeExportButton badge={badge} ready={state === 'saved'} onExported={setBadge} />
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
          <Section icon={Building2} title={t('sections.company')} hint={t('sections.companyHint')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('fields.companyName.label')}
                name="company.name"
                icon={Building2}
                placeholder={t('fields.companyName.placeholder')}
                maxLength={S}
                value={company.name}
                onChange={(event) => setCompany({ name: event.target.value })}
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
                onChange={(event) => setCompany({ tagline: event.target.value })}
                error={error('company.tagline')}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <BadgeLogoField badge={badge} slot="logo" onUploaded={onImage} />
              <BadgeLogoField badge={badge} slot="secondaryLogo" onUploaded={onImage} />
            </div>
            <FormField
              label={t('fields.companyAddress.label')}
              name="company.address"
              icon={MapPin}
              placeholder={t('fields.companyAddress.placeholder')}
              optionalLabel={optional}
              maxLength={BADGE_LIMITS.addressMax}
              value={company.address}
              onChange={(event) => setCompany({ address: event.target.value })}
              error={error('company.address')}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('fields.companyPhone.label')}
                name="company.phone"
                type="tel"
                icon={Phone}
                placeholder={t('fields.companyPhone.placeholder')}
                optionalLabel={optional}
                maxLength={25}
                value={company.phone}
                onChange={(event) => setCompany({ phone: event.target.value })}
                error={error('company.phone')}
              />
              <FormField
                label={t('fields.companyEmail.label')}
                name="company.email"
                type="email"
                icon={Mail}
                placeholder={t('fields.companyEmail.placeholder')}
                optionalLabel={optional}
                maxLength={S}
                value={company.email}
                onChange={(event) => setCompany({ email: event.target.value })}
                error={error('company.email')}
              />
            </div>
            <FormField
              label={t('fields.companyWebsite.label')}
              name="company.website"
              type="url"
              icon={Globe}
              placeholder={t('fields.companyWebsite.placeholder')}
              optionalLabel={optional}
              maxLength={120}
              value={company.website}
              onChange={(event) => setCompany({ website: event.target.value })}
              error={error('company.website')}
            />
          </Section>

          <Section icon={UserRound} title={t('sections.holder')} hint={t('sections.holderHint')}>
            <BadgePhotoField badge={badge} onUploaded={onImage} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('fields.fullName.label')}
                name="holder.fullName"
                icon={UserRound}
                placeholder={t('fields.fullName.placeholder')}
                maxLength={S}
                value={holder.fullName}
                onChange={(event) => setHolder({ fullName: event.target.value })}
                error={error('holder.fullName')}
              />
              <FormField
                label={t('fields.jobTitle.label')}
                name="holder.jobTitle"
                icon={Briefcase}
                placeholder={t('fields.jobTitle.placeholder')}
                maxLength={S}
                value={holder.jobTitle}
                onChange={(event) => setHolder({ jobTitle: event.target.value })}
                error={error('holder.jobTitle')}
              />
              <FormField
                label={t('fields.department.label')}
                name="holder.department"
                icon={Network}
                placeholder={t('fields.department.placeholder')}
                optionalLabel={optional}
                maxLength={S}
                value={holder.department}
                onChange={(event) => setHolder({ department: event.target.value })}
                error={error('holder.department')}
              />
              <FormField
                label={t('fields.employeeId.label')}
                name="holder.employeeId"
                icon={Hash}
                placeholder={t('fields.employeeId.placeholder')}
                optionalLabel={optional}
                maxLength={40}
                value={holder.employeeId}
                onChange={(event) => setHolder({ employeeId: event.target.value })}
                error={error('holder.employeeId')}
              />
              <FormField
                label={t('fields.holderPhone.label')}
                name="holder.phone"
                type="tel"
                icon={Phone}
                placeholder={t('fields.holderPhone.placeholder')}
                optionalLabel={optional}
                maxLength={25}
                value={holder.phone}
                onChange={(event) => setHolder({ phone: event.target.value })}
                error={error('holder.phone')}
              />
              <FormField
                label={t('fields.holderEmail.label')}
                name="holder.email"
                type="email"
                icon={Mail}
                placeholder={t('fields.holderEmail.placeholder')}
                optionalLabel={optional}
                maxLength={S}
                value={holder.email}
                onChange={(event) => setHolder({ email: event.target.value })}
                error={error('holder.email')}
              />
            </div>
          </Section>

          <Section icon={IdCard} title={t('sections.card')}>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-semibold text-fg sm:text-[13px]">
                {t('category.label')}
              </legend>
              <p className="-mt-1 mb-1 text-[13px] text-fg-subtle sm:text-xs">
                {t('category.hint')}
              </p>
              <div
                role="radiogroup"
                aria-label={t('category.label')}
                className="grid gap-2 sm:grid-cols-3"
              >
                {BADGE_CATEGORIES.map((category) => {
                  const active = draft.content.category === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setContent({ category })}
                      className={cn(
                        'flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors',
                        active
                          ? 'border-primary bg-primary-soft ring-1 ring-primary'
                          : 'border-line hover:border-line-strong',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 h-4 w-6 shrink-0 rounded-sm"
                        style={{ backgroundColor: BADGE_CATEGORY_COLORS[category] }}
                      />
                      <span className="min-w-0">
                        <span
                          className={cn(
                            'block text-sm font-semibold sm:text-[13px]',
                            active ? 'text-brand' : 'text-fg',
                          )}
                        >
                          {t(`category.${category}`)}
                        </span>
                        <span className="mt-0.5 block text-xs text-fg-muted">
                          {t(`category.${category}Hint`)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={tBadges('fields.title.label')}
                name="title"
                icon={IdCard}
                placeholder={tBadges('fields.title.placeholder')}
                maxLength={BADGE_LIMITS.titleMax}
                value={draft.title}
                onChange={(event) => update({ title: event.target.value })}
              />
              <FormSelect<Locale>
                label={tBadges('fields.language.label')}
                icon={Languages}
                placeholder={tBadges('languages.fr')}
                value={draft.language}
                onChange={(value) => update({ language: value ?? draft.language })}
                options={[
                  { value: 'fr', label: tBadges('languages.fr') },
                  { value: 'en', label: tBadges('languages.en') },
                ]}
              />
              <DatePicker
                label={t('fields.validUntil.label')}
                name="validUntil"
                icon={CalendarClock}
                placeholder={t('fields.validUntil.placeholder')}
                optionalLabel={optional}
                min={formatDateValue(today(), 'day')}
                yearsBack={0}
                yearsAhead={10}
                value={draft.content.validUntil}
                onChange={(value) => setContent({ validUntil: value })}
                error={error('validUntil')}
              />
            </div>
            <TextAreaField
              label={t('fields.returnNotice.label')}
              name="returnNotice"
              icon={MessageSquareText}
              placeholder={t('fields.returnNotice.placeholder')}
              optionalLabel={optional}
              maxLength={BADGE_LIMITS.noticeMax}
              rows={2}
              value={draft.content.returnNotice}
              onChange={(event) => setContent({ returnNotice: event.target.value })}
              error={error('returnNotice')}
            />
            <div className="grid gap-1">
              <Checkbox
                label={t('fields.showPhotoOnVerification')}
                checked={draft.content.showPhotoOnVerification}
                onChange={(event) => setContent({ showPhotoOnVerification: event.target.checked })}
              />
              <p className="pl-6.5 text-[13px] text-fg-subtle sm:text-xs">
                {t('fields.showPhotoOnVerificationHint')}
              </p>
            </div>
          </Section>

          <Section icon={Palette} title={t('sections.appearance')}>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold text-fg sm:text-[13px]">
                {t('fields.template')}
              </legend>
              <div
                role="radiogroup"
                aria-label={t('fields.template')}
                className="grid grid-cols-3 gap-2"
              >
                {BADGE_TEMPLATES.map((template) => {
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
                      <BadgeCard
                        {...cardProps}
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
                      onClick={() => setContent({ accentColor: color })}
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
                    onChange={(event) => setContent({ accentColor: event.target.value })}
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
              <BadgeCard
                {...cardProps}
                side={side}
                watermark={t('watermark')}
                className="drop-shadow-md"
              />
            </figure>
          ))}
          <p className="text-xs text-fg-subtle">{t('previewHint')}</p>
          <BadgeExports badge={badge} siteUrl={siteUrl} />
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
              {tBadges('cancel')}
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
