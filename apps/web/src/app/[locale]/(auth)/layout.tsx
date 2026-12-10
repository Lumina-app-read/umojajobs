import { type ReactNode } from 'react';
import { SiteHeader } from '@/components/layout/site-header';

/**
 * Pages de compte (connexion, inscription, mot de passe, double authentification) : en-tête
 * seul, sans pied de page. Sur mobile, le formulaire occupe l'écran et reste centré, à portée
 * du pouce.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="flex flex-1 flex-col justify-center">
        {children}
      </main>
    </>
  );
}
