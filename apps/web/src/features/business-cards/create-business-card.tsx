'use client';

import {
  BUSINESS_CARD_LIMITS,
  type BusinessCardResponse,
  type Locale,
} from '@opportinities/shared';
import { Contact, Plus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api/client';
import { useFormErrors } from '@/lib/use-form-errors';

/** Nouvelle carte de visite : un nom, puis l'éditeur. */
export function CreateBusinessCardButton() {
  const t = useTranslations('businessCards');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { fromApiError } = useFormErrors();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const created = await api.post<BusinessCardResponse>('/me/business-cards', {
        title: title.trim() || t('title'),
        language: locale,
      });
      router.push(`/dashboard/business-cards/${created.id}`);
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
            <Button type="submit" form="business-card-create-form" icon={Plus} loading={pending}>
              {t('createSubmit')}
            </Button>
          </>
        }
      >
        <form id="business-card-create-form" onSubmit={submit} className="grid gap-4">
          <FormField
            label={t('fields.title.label')}
            name="title"
            icon={Contact}
            placeholder={t('fields.title.placeholder')}
            maxLength={BUSINESS_CARD_LIMITS.titleMax}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={error}
            autoFocus
          />
        </form>
      </Dialog>
    </>
  );
}
