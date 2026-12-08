import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

const toBoolean = ({ value }: { value: unknown }): unknown => {
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
};

/**
 * Variables d'environnement acceptées par l'API. Toute variable obligatoire manquante ou
 * invalide arrête le démarrage, sans jamais afficher les valeurs.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  API_PORT = 4000;

  /** URL publique de l'application web : liens des emails et origine autorisée (CSRF). */
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  APP_URL!: string;

  /** Obligatoire : URL PostgreSQL. */
  @Matches(/^postgres(ql)?:\/\/\S+$/)
  DATABASE_URL!: string;

  /** Obligatoire : URL Redis (limitation du nombre de requêtes). */
  @Matches(/^rediss?:\/\/\S+$/)
  REDIS_URL!: string;

  /** Stockage objet privé compatible S3 (Garage en développement). Point d'accès facultatif sur AWS. */
  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  S3_ENDPOINT?: string;

  @IsString()
  @MinLength(1)
  S3_REGION!: string;

  @Matches(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)
  S3_BUCKET!: string;

  @IsString()
  @MinLength(1)
  S3_ACCESS_KEY_ID!: string;

  @IsString()
  @MinLength(1)
  S3_SECRET_ACCESS_KEY!: string;

  /** Adressage « point d'accès/bucket » (Garage, MinIO) plutôt que « bucket.point d'accès ». */
  @Transform(toBoolean)
  @IsBoolean()
  S3_FORCE_PATH_STYLE = false;

  /** Durée de validité des liens de téléchargement signés, en secondes. */
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(900)
  FILE_URL_TTL_SECONDS = 60;

  /** Taille maximale d'un document d'offre, en mégaoctets. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  JOB_FILE_MAX_MB = 10;

  /** Clé de chiffrement AES-256 (32 octets encodés en base64) pour les secrets TOTP. */
  @Matches(/^[A-Za-z0-9+/]{43}=$/)
  APP_ENCRYPTION_KEY!: string;

  @IsString()
  @MinLength(1)
  SMTP_HOST!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT!: number;

  @Transform(toBoolean)
  @IsBoolean()
  SMTP_SECURE = false;

  /** API Chariow (recharges de crédits). Sans clé, le paiement reste fermé. */
  // http et localhost acceptés pour les tests (faux serveur Chariow) ; https en production.
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  CHARIOW_API_BASE_URL = 'https://api.chariow.com/v1';

  @IsOptional()
  @IsString()
  CHARIOW_API_KEY?: string;

  /** Secret de signature des Pulses (webhooks), propre à chaque Pulse (whsec_…). */
  @IsOptional()
  @IsString()
  CHARIOW_PULSE_SECRET?: string;

  /** API OpenAI (Career Studio). Sans clé ni modèle, l'assistant IA reste fermé. */
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  OPENAI_API_BASE_URL = 'https://api.openai.com/v1';

  @IsOptional()
  @IsString()
  OPENAI_API_KEY?: string;

  @IsOptional()
  @IsString()
  OPENAI_MODEL?: string;

  /** Délai maximal d'un appel à OpenAI (ms). */
  @Type(() => Number)
  @IsInt()
  @Min(1_000)
  @Max(120_000)
  OPENAI_TIMEOUT_MS = 30_000;

  /**
   * Export PDF du Career Studio : adresse interne de l'application web (page d'impression) et
   * chemin du navigateur Chromium sans interface. Sans chemin, l'export reste fermé.
   */
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  STUDIO_RENDER_BASE_URL = 'http://localhost:3000';

  @IsOptional()
  @IsString()
  CHROMIUM_EXECUTABLE_PATH?: string;

  /**
   * Chromium sans bac à sable : nécessaire dans un conteneur Docker (pas d'espaces de noms
   * utilisateur). Le navigateur n'imprime que la page d'impression de l'application.
   */
  @Transform(toBoolean)
  @IsBoolean()
  CHROMIUM_NO_SANDBOX = false;

  /**
   * Jeton partagé avec le serveur de l'application web : ses lectures publiques mises en cache
   * ne comptent pas dans la limite par adresse IP (toutes viennent de la même adresse interne).
   * Facultatif ; au moins 32 caractères.
   */
  @IsOptional()
  @IsString()
  @MinLength(32)
  INTERNAL_API_TOKEN?: string;

  /**
   * Garde-fou : générations IA (payées) par utilisateur et par période de 24 heures, contre les
   * scripts et les abus. Le prix en crédits est fixé dans l'administration (coûts des services).
   */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  STUDIO_AI_DAILY_LIMIT = 60;

  /** Tarifs OpenAI du modèle configuré, en USD par million de tokens (estimation des coûts). */
  @IsOptional()
  @Matches(/^\d+(\.\d+)?$/)
  OPENAI_PRICE_INPUT_USD_PER_MTOK?: string;

  @IsOptional()
  @Matches(/^\d+(\.\d+)?$/)
  OPENAI_PRICE_OUTPUT_USD_PER_MTOK?: string;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASSWORD?: string;

  /** Expéditeur des emails, par exemple « CM-Services <no-reply@exemple.com> ». */
  @IsString()
  @MinLength(3)
  MAIL_FROM!: string;

  /** Version des conditions d'utilisation acceptées à l'inscription. */
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  TERMS_VERSION!: string;

  /** Cookies `Secure` (préfixe `__Host-`). Obligatoire en production. */
  @Transform(toBoolean)
  @IsBoolean()
  COOKIE_SECURE = true;

  /** Tâches planifiées (activation et expiration des offres). Désactivées dans les tests. */
  @Transform(toBoolean)
  @IsBoolean()
  SCHEDULED_TASKS_ENABLED = true;

  /** Nombre de proxys de confiance devant l'API (Nginx : 1). Sert à lire la véritable IP du client. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(5)
  TRUST_PROXY = 0;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  SESSION_TTL_DAYS = 30;

  /**
   * Délai de sécurité (heures) avant qu'un nouveau moyen de retrait puisse servir : le titulaire
   * alerté a le temps de réagir si quelqu'un d'autre l'a ajouté. 0 désactive le délai.
   */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(720)
  WITHDRAWAL_METHOD_COOLDOWN_HOURS = 72;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  SESSION_IDLE_TIMEOUT_HOURS = 168;

  /** Durée maximale d'une session donnant accès à l'administration (modérateur, admin, super admin). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(72)
  PRIVILEGED_SESSION_TTL_HOURS = 6;

  /** Inactivité maximale d'une session donnant accès à l'administration. */
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(480)
  PRIVILEGED_SESSION_IDLE_TIMEOUT_MINUTES = 15;

  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(20)
  AUTH_MAX_FAILED_LOGINS = 5;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  AUTH_LOCKOUT_MINUTES = 15;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  // Une variable vide (« NOM= » dans un fichier d'environnement Docker) vaut une variable absente :
  // les facultatives restent désactivées, les obligatoires sont signalées comme manquantes.
  const defined = Object.fromEntries(Object.entries(config).filter(([, value]) => value !== ''));
  const validated = plainToInstance(EnvironmentVariables, defined, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (validated.NODE_ENV === NodeEnv.Production && !validated.COOKIE_SECURE) {
    throw new Error(
      "Configuration d'environnement invalide — COOKIE_SECURE doit être true en production",
    );
  }

  if (errors.length > 0) {
    // Les messages ne contiennent que les noms des variables et les contraintes, jamais les valeurs.
    const details = errors
      .map((error) => `${error.property}: ${Object.keys(error.constraints ?? {}).join(', ')}`)
      .join('; ');
    throw new Error(`Configuration d'environnement invalide — ${details}`);
  }

  return validated;
}
