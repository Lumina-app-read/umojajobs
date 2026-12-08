/**
 * Rôle PostgreSQL de l'API, distinct du propriétaire des tables (audit de sécurité, 8 décembre 2026).
 *
 * Les migrations et le seed s'exécutent avec le propriétaire (DATABASE_URL). L'API se connecte avec
 * APP_DB_USER, qui ne peut que lire et écrire les lignes : ni TRUNCATE, ni modification du schéma, ni
 * désactivation des déclencheurs qui protègent les journaux et les registres financiers. Une faille
 * dans l'API ne permet donc pas de réécrire l'historique.
 *
 * Idempotent : relancé à chaque déploiement, après `prisma migrate deploy` (droits sur les nouvelles
 * tables, mot de passe à jour). Sans APP_DB_USER, rien n'est fait (développement).
 *
 * Usage (depuis apps/api) : pnpm db:provision-app-role
 */
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '../src/generated/prisma/client';

loadEnv({
  path: [resolve(__dirname, '../.env'), resolve(__dirname, '../../../.env')],
  quiet: true,
});

const ROLE_NAME = /^[a-z_][a-z0-9_]{2,62}$/;

/** Littéral SQL : guillemets simples doublés (standard_conforming_strings, actif par défaut). */
const literal = (value: string): string => `'${value.replace(/'/g, "''")}'`;

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  const role = process.env.APP_DB_USER;
  const password = process.env.APP_DB_PASSWORD;
  if (!connectionString) throw new Error('DATABASE_URL est absent.');
  if (!role) {
    console.log('APP_DB_USER absent : aucun rôle applicatif à préparer.');
    return;
  }
  if (!ROLE_NAME.test(role)) throw new Error('APP_DB_USER : lettres minuscules, chiffres et _.');
  if (!password || password.length < 24) {
    throw new Error('APP_DB_PASSWORD doit contenir au moins 24 caractères.');
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const [current] = await prisma.$queryRawUnsafe<{ owner: string; database: string }[]>(
      'SELECT current_user AS owner, current_database() AS database',
    );
    if (!current) throw new Error('Connexion à la base impossible.');
    const { owner, database } = current;
    if (owner === role) throw new Error('APP_DB_USER doit être différent du propriétaire.');
    const id = `"${role}"`;
    const statements = [
      `DO $$ BEGIN
         IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${literal(role)}) THEN
           CREATE ROLE ${id} LOGIN;
         END IF;
       END $$`,
      `ALTER ROLE ${id} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
         CONNECTION LIMIT 50 PASSWORD ${literal(password)}`,
      `REVOKE ALL ON DATABASE "${database}" FROM PUBLIC`,
      `GRANT CONNECT, TEMPORARY ON DATABASE "${database}" TO ${id}`,
      `REVOKE CREATE ON SCHEMA public FROM PUBLIC`,
      `REVOKE ALL ON SCHEMA public FROM ${id}`,
      `GRANT USAGE ON SCHEMA public TO ${id}`,
      `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${id}`,
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${id}`,
      // Historique des migrations : lecture seule, jamais réécrit par l'API.
      `REVOKE INSERT, UPDATE, DELETE ON TABLE "_prisma_migrations" FROM ${id}`,
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${id}`,
      `ALTER DEFAULT PRIVILEGES FOR ROLE "${owner}" IN SCHEMA public
         GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${id}`,
      `ALTER DEFAULT PRIVILEGES FOR ROLE "${owner}" IN SCHEMA public
         GRANT USAGE, SELECT ON SEQUENCES TO ${id}`,
    ];
    await prisma.$transaction(async (tx) => {
      for (const statement of statements) await tx.$executeRawUnsafe(statement);
    });
    console.log(`Rôle applicatif « ${role} » prêt (lecture et écriture des lignes uniquement).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exit(1);
});
