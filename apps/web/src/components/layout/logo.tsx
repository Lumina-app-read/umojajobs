import Image from 'next/image';
import { cn } from '@/lib/cn';

/** Proportions du fichier recadré de `public/images/logos` : symbole au-dessus de « Services ». */
const RATIO = 392 / 256;
/** Le logo est empilé : affiché un peu plus haut que la taille demandée pour rester lisible. */
const SCALE = 1.25;

/**
 * Logo CM-Services complet (symbole et « Services »), bleu sur fond clair et blanc sur fond
 * sombre : les deux images sont dans le HTML et la classe `dark` choisit avant le premier
 * affichage (aucun clignotement). Image décorative : le lien qui l'entoure porte le nom.
 */
export function Logo({
  className,
  size = 32,
  onDark = false,
}: {
  className?: string;
  /** Hauteur de référence, en pixels (le logo affiché mesure 1,25 fois cette hauteur). */
  size?: number;
  /** Fond toujours sombre (panneau bleu nuit) : logo blanc quel que soit le thème. */
  onDark?: boolean;
}) {
  const height = Math.round(size * SCALE);
  const common = {
    width: Math.round(height * RATIO),
    height,
    unoptimized: true,
    loading: 'eager',
  } as const;
  const dark = '/images/logos/cm-logo-dark.png';
  return (
    <span className={cn('inline-flex shrink-0', className)}>
      {onDark ? (
        <Image {...common} alt="" src={dark} />
      ) : (
        <>
          <Image {...common} alt="" src="/images/logos/cm-logo-light.png" className="dark:hidden" />
          <Image {...common} alt="" src={dark} className="hidden dark:block" />
        </>
      )}
    </span>
  );
}
