'use client';

import { BADGE_LIMITS, type BadgeResponse, type Locale } from '@opportinities/shared';
import { IdCard, Languages, Plus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormSelect } from '@/components/ui/form-controls';
import { FormField } from '@/components/ui/form-field';
import { useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api/client';
import { useFormErrors } from '@/lib/use-form-errors';

/** Nouveau badge : un nom et la langue des mentions, puis l'éditeur. */
export function CreateBadgeButton() {
  const t = useTranslations('badges');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { fromApiError } = useFormErrors();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<Locale>(locale);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const created = await api.post<BadgeResponse>('/me/badges', {
        title: title.trim() || t('title'),
        language,
      });
      router.push(`/dashboard/badges/${created.id}`);
    } catch (caught) {
      setError(fromApiError(caught).message);
      setPending(false);
    }
  }

  return (
    <>
      <Button icon={Plus} onClick={() => setOpen(true)}>
        {t('create')}
      </Button>
      <Dialog
        open={open}
        onClose={() => !pending && setOpen(false)}
        title={t('createTitle')}
        description={t('createIntro')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" icon={X} disabled={pending} onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" form="badge-create-form" icon={Plus} loading={pending}>
              {t('createSubmit')}
            </Button>
          </>
        }
      >
        <form id="badge-create-form" onSubmit={submit} className="grid gap-4">
          <FormField
            label={t('fields.title.label')}
            name="title"
            icon={IdCard}
            placeholder={t('fields.title.placeholder')}
            maxLength={BADGE_LIMITS.titleMax}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={error}
            autoFocus
          />
          <FormSelect<Locale>
            label={t('fields.language.label')}
            icon={Languages}
            placeholder={t('languages.fr')}
            value={language}
            onChange={(value) => setLanguage(value ?? locale)}
            options={[
              { value: 'fr', label: t('languages.fr') },
              { value: 'en', label: t('languages.en') },
            ]}
          />
        </form>
      </Dialog>
    </>
  );
}
