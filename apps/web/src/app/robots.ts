import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

/** Espaces privés, impression, vérification de badges et API : jamais explorés. */
const PRIVATE = ['/api/', '/*/dashboard', '/*/admin', '/*/print', '/*/design', '/*/verify/'];

/**
 * Robots des moteurs de réponse et assistants IA (ChatGPT, Claude, Perplexity, Gemini, Apple,
 * Microsoft Copilot via Bing, Meta, Mistral) : nommés explicitement pour qu'ils puissent citer
 * CM-Services. Un robot nommé ne lit que son propre groupe : les zones privées y sont répétées.
 */
const AI_AGENTS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'anthropic-ai',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Bingbot',
  'meta-externalagent',
  'MistralAI-User',
];

/** Pages publiques ouvertes à tous les robots ; résumé pour les assistants IA dans /llms.txt. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE },
      { userAgent: AI_AGENTS, allow: ['/', '/llms.txt'], disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
