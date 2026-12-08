import { totp } from '../../src/auth/totp/totp';
import { type ApiClient, STRONG_PASSWORD } from './api-client';

/**
 * Inscription TOTP d'un compte connecté (obligatoire pour modérateurs et administrateurs) :
 * mot de passe redemandé, puis premier code. Renvoie le secret pour les vérifications suivantes.
 */
export async function enrollTotp(api: ApiClient, password = STRONG_PASSWORD): Promise<string> {
  const setup = await api.post('/api/v1/auth/mfa/totp/setup', { currentPassword: password });
  if (setup.status !== 200) throw new Error(`Inscription TOTP refusée (${setup.status})`);
  const { secret } = setup.body as { secret: string };
  const enabled = await api.post('/api/v1/auth/mfa/totp/enable', { code: totp(secret) });
  if (enabled.status !== 200) throw new Error(`Activation TOTP refusée (${enabled.status})`);
  return secret;
}
