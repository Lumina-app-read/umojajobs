'use client';

import { BADGE_LIMITS, type BadgeImageSlot, type BadgeResponse } from '@opportinities/shared';
import { Camera, Check, ImagePlus, ImageUp, Trash2, UserRound, X, ZoomIn } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FieldHint, FieldLabel } from '@/components/ui/form-field';
import { toast } from '@/components/ui/toast';
import { api, apiUpload } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { type CropState, cropRect, INITIAL_CROP, MAX_ZOOM, normalizeCrop, panCrop } from './crop';

const PHOTO_RATIO = BADGE_LIMITS.photo.width / BADGE_LIMITS.photo.height;
const ACCEPT = BADGE_LIMITS.imageTypes.join(',');

/** Adresse privée d'une image du badge (servie au seul propriétaire), versionnée pour le cache. */
export const badgeImageUrl = (badgeId: string, slot: BadgeImageSlot, version: string) =>
  `/api/v1/me/badges/${badgeId}/images/${slot}?v=${encodeURIComponent(version)}`;

async function send(badgeId: string, slot: BadgeImageSlot, blob: Blob, name: string) {
  const form = new FormData();
  form.append('file', blob, name);
  return apiUpload<BadgeResponse>(`/me/badges/${badgeId}/images/${slot}`, form);
}

/**
 * Photo du titulaire : prise directement avec la caméra du téléphone (« capture ») ou choisie
 * dans la galerie, puis cadrée en portrait 3:4. Le navigateur envoie une image déjà cadrée,
 * ré-encodée en JPEG : les métadonnées (position GPS) ne partent jamais.
 */
export function BadgePhotoField({
  badge,
  onUploaded,
}: {
  badge: BadgeResponse;
  onUploaded: (badge: BadgeResponse) => void;
}) {
  const t = useTranslations('badges.images');
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<HTMLImageElement | null>(null);
  const [busy, setBusy] = useState(false);
  const version = badge.images.photo?.version;

  function pick(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => setSource(image);
    image.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error(t('unreadable'));
    };
    image.src = url;
  }

  function closeCrop() {
    if (source) URL.revokeObjectURL(source.src);
    setSource(null);
  }

  async function upload(blob: Blob) {
    setBusy(true);
    try {
      onUploaded(await send(badge.id, 'photo', blob, 'photo.jpg'));
      closeCrop();
    } catch {
      toast.error(t('uploadError'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      onUploaded(await api.delete<BadgeResponse>(`/me/badges/${badge.id}/images/photo`));
    } catch {
      toast.error(t('removeError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <FieldLabel>{t('photo')}</FieldLabel>
      <div className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:items-center">
        <div className="grid aspect-[3/4] w-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-surface-2 text-fg-subtle">
          {version ? (
            // eslint-disable-next-line @next/next/no-img-element -- image privée servie par l'API
            <img
              src={badgeImageUrl(badge.id, 'photo', version)}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <UserRound className="size-8" aria-hidden="true" />
          )}
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={Camera}
              disabled={busy}
              onClick={() => cameraInput.current?.click()}
            >
              {t('takePhoto')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={ImagePlus}
              disabled={busy}
              onClick={() => galleryInput.current?.click()}
            >
              {t('choosePhoto')}
            </Button>
            {version && (
              <Button
                variant="ghost"
                size="sm"
                icon={Trash2}
                loading={busy}
                onClick={() => void remove()}
              >
                {t('remove')}
              </Button>
            )}
          </div>
          <FieldHint>{t('photoHint')}</FieldHint>
        </div>
      </div>
      {/* « capture » ouvre directement la caméra frontale sur téléphone ; ignoré sur ordinateur. */}
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="user"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <input
        ref={galleryInput}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {source && (
        <PhotoCropDialog
          source={source}
          busy={busy}
          onCancel={closeCrop}
          onConfirm={(blob) => void upload(blob)}
        />
      )}
    </div>
  );
}

/** Fenêtre de cadrage : glisser pour déplacer, curseur (ou molette) pour zoomer. */
function PhotoCropDialog({
  source,
  busy,
  onCancel,
  onConfirm,
}: {
  source: HTMLImageElement;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void;
}) {
  const t = useTranslations('badges.images');
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [crop, setCrop] = useState<CropState>(INITIAL_CROP);
  const [frameWidth, setFrameWidth] = useState(240);
  const { naturalWidth: width, naturalHeight: height } = source;

  useEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(
      ([entry]) => entry && setFrameWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rect = cropRect(width, height, PHOTO_RATIO, crop);
  const scale = frameWidth / rect.width;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const deltaX = event.clientX - drag.current.x;
    const deltaY = event.clientY - drag.current.y;
    drag.current = { x: event.clientX, y: event.clientY };
    setCrop((current) => panCrop(width, height, PHOTO_RATIO, current, deltaX, deltaY, frameWidth));
  }

  function confirm() {
    const canvas = document.createElement('canvas');
    canvas.width = BADGE_LIMITS.photo.width;
    canvas.height = BADGE_LIMITS.photo.height;
    canvas
      .getContext('2d')
      ?.drawImage(
        source,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    canvas.toBlob((blob) => blob && onConfirm(blob), 'image/jpeg', 0.92);
  }

  return (
    <Dialog
      open
      onClose={() => !busy && onCancel()}
      title={t('cropTitle')}
      description={t('cropIntro')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" icon={X} disabled={busy} onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button icon={Check} loading={busy} onClick={confirm}>
            {t('confirmCrop')}
          </Button>
        </>
      }
    >
      <div className="grid justify-items-center gap-4">
        <div
          ref={frame}
          className="relative aspect-[3/4] w-full max-w-60 cursor-grab touch-none overflow-hidden rounded-xl bg-surface-2 ring-1 ring-line active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(event) =>
            setCrop((current) =>
              normalizeCrop(width, height, PHOTO_RATIO, {
                ...current,
                zoom: current.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08),
              }),
            )
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- image locale non envoyée */}
          <img
            src={source.src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none origin-top-left"
            style={{
              width: width * scale,
              height: height * scale,
              transform: `translate(${-rect.x * scale}px, ${-rect.y * scale}px)`,
            }}
          />
          <div className="pointer-events-none absolute inset-[12%_18%_30%] rounded-[50%] border border-dashed border-white/80 shadow-[0_0_0_999px_rgb(0_0_0/0.18)]" />
        </div>
        <label className="flex w-full max-w-60 items-center gap-3 text-sm text-fg-muted">
          <ZoomIn className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('zoom')}</span>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            aria-label={t('zoom')}
            onChange={(event) =>
              setCrop((current) =>
                normalizeCrop(width, height, PHOTO_RATIO, {
                  ...current,
                  zoom: Number(event.target.value),
                }),
              )
            }
            className="w-full accent-primary"
          />
        </label>
      </div>
    </Dialog>
  );
}

/** Logo principal ou second logo : proportions et transparence conservées par l'API. */
export function BadgeLogoField({
  badge,
  slot,
  onUploaded,
}: {
  badge: BadgeResponse;
  slot: 'logo' | 'secondaryLogo';
  onUploaded: (badge: BadgeResponse) => void;
}) {
  const t = useTranslations('badges.images');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const version = badge.images[slot]?.version;

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onUploaded(await send(badge.id, slot, file, file.name));
    } catch {
      toast.error(t('uploadError'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      onUploaded(await api.delete<BadgeResponse>(`/me/badges/${badge.id}/images/${slot}`));
    } catch {
      toast.error(t('removeError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <FieldLabel>{t(slot)}</FieldLabel>
      <div className="flex flex-wrap items-center gap-3">
        <div
          className={cn(
            'grid h-14 w-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-line p-1.5',
            // Damier discret : la transparence du logo reste visible.
            'bg-[conic-gradient(var(--color-surface-2)_25%,transparent_0_50%,var(--color-surface-2)_0_75%,transparent_0)] bg-[length:12px_12px]',
          )}
        >
          {version ? (
            // eslint-disable-next-line @next/next/no-img-element -- image privée servie par l'API
            <img
              src={badgeImageUrl(badge.id, slot, version)}
              alt=""
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <ImageUp className="size-5 text-fg-subtle" aria-hidden="true" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={ImagePlus}
            loading={busy}
            onClick={() => input.current?.click()}
          >
            {version ? t('replace') : t('addLogo')}
          </Button>
          {version && (
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              disabled={busy}
              onClick={() => void remove()}
            >
              {t('remove')}
            </Button>
          )}
        </div>
      </div>
      <FieldHint>{slot === 'logo' ? t('logoHint') : t('secondaryLogoHint')}</FieldHint>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </div>
  );
}
