# Corrections de sécurité — 8 décembre 2026

Ce document fait suite à l'audit de sécurité du même jour. Le propriétaire a donné son accord pour corriger toutes les failles graves et moyennes.

## 1. Objectif

Corriger les failles de gravité élevée et moyenne relevées par l'audit, sans changer ni les tarifs, ni les clés, ni les paramètres financiers.

## 2. Corrections réalisées

| Réf. | Faille | Correction |
| --- | --- | --- |
| E1 | L'API se connectait à PostgreSQL en super-utilisateur | L'API utilise désormais un rôle `APP_DB_USER` limité à la lecture et à l'écriture des lignes. Ce rôle est créé ou mis à jour par le service `migrate` (`apps/api/scripts/provision-app-role.ts`). L'historique des migrations est en lecture seule pour l'API. |
| E2 | Retraits possibles sans nouvelle vérification | Le mot de passe est redemandé pour ajouter un moyen de retrait et pour chaque demande. L'ajout d'un moyen déclenche une alerte (notification et email) et une entrée au journal de sécurité. Un nouveau moyen n'est utilisable qu'après un délai de sécurité (`WITHDRAWAL_METHOD_COOLDOWN_HOURS`, 72 h par défaut). |
| E3 | Remboursements Chariow non traités | Voir le détail ci-dessous. |
| M1 | Modérateurs sans double authentification obligatoire | Le TOTP est désormais obligatoire pour les modérateurs. |
| M2 | Verrouillage de compte utilisable pour déconnecter un tiers | Les mauvais mots de passe à la connexion verrouillent toujours le compte, mais ne ferment plus les sessions ouvertes du titulaire. |
| M3 | Activation du TOTP sans preuve supplémentaire | Le mot de passe est redemandé avant l'activation. Une alerte est envoyée au titulaire. |
| M5 | Chromium sans filtrage réseau | Chromium ne peut joindre que l'origine de la page d'impression. Nginx refuse depuis Internet les routes `/api/v1/internal/*` et `/<langue>/print/*`. |
| M6 | Pulses Chariow non signées enregistrées sans limite | Une Pulse sans signature valide n'est plus enregistrée. |
| M7 | Contrôle des PDF contournable | Les noms masqués (`#xx`) sont décodés. Les flux d'objets compressés (`/ObjStm`) sont décompressés, avec un plafond de 50 Mo, puis contrôlés. Un flux illisible entraîne le refus du fichier. La liste des actions refusées est élargie. |
| F4 | Commissions pouvant rester bloquées | La libération traite les commissions par ancienneté et exclut d'emblée celles qui ne peuvent pas être libérées. |

### Détail de E3 (remboursements Chariow)

- Les recharges des 120 derniers jours sont relues chez Chariow. Seul le champ documenté `is_access_revoked` est utilisé.
- Les Pulses déclenchent aussi cette vérification.
- En cas de remboursement, une seule transaction :
  - passe la commande à l'état `refunded` ;
  - retire les crédits restants ;
  - annule les commissions non versées, avec des écritures compensatoires ;
  - signale pour revue manuelle les commissions déjà engagées dans un retrait ;
  - enregistre la perte en comptabilité ;
  - alerte l'acheteur.
- Une commission financée par une recharge remboursée n'est jamais libérée.

## 3. Fichiers créés

- `apps/api/scripts/provision-app-role.ts`
- `apps/api/test/support/mfa.ts`
- `apps/api/prisma/migrations/20261208120000_add_security_notifications/`
- `apps/api/prisma/migrations/20261208121000_add_payment_revocations/`
- `apps/api/prisma/migrations/20261208122000_allow_order_refund/`

## 4. Fichiers modifiés

- **API** :
  - authentification et double authentification ;
  - retraits ;
  - paiements et réconciliation ;
  - inspection PDF ;
  - rendu PDF ;
  - configuration.
- **Paquets partagés** : types partagés et traductions FR/EN.
- **Formulaires web** : double authentification, retraits, icônes et statuts.
- **Déploiement** : Nginx, Dockerfile de l'API, Compose de production, `production.env.example`, `docs/DEPLOIEMENT.md`.

## 5. Migrations

- **Nouveaux types de notification** : `mfa_enabled`, `withdrawal_method_added`, `credits_refunded`.
- **Nouveaux événements de sécurité** : `withdrawal_method_added`, `credits_refunded`.
- **Nouveaux états et types** :
  - commande `refunded` ;
  - écritures `commission_reversal` et `credit_purchase_refund`.
- **Table `payments`** : nouvelles colonnes `revocation_checked_at` et `revoked_at`.
- **Déclencheur `credit_orders_guard`** : seul le passage « payée → remboursée » est autorisé, et une commande remboursée ne change plus d'état.

## 6. Dépendances

Aucune nouvelle dépendance.

## 7 et 8. Tests exécutés et résultats

| Vérification | Résultat |
| --- | --- |
| Tests unitaires de l'API | 190 réussis sur 190 |
| Tests unitaires du web | 162 réussis sur 162 |
| Tests de bout en bout concernés : authentification, double authentification, modération, offres, recherche, déverrouillages, paiements, retraits, utilisateurs, catalogue, finance, Career Studio IA | tous réussis, dont un nouveau test du remboursement Chariow |
| TypeScript et ESLint (API et web) | sans erreur |

## 9. Problèmes

- Le script du rôle restreint n'a pas été exécuté sur une base réelle : le test sur la base de développement a été bloqué par la protection automatique, car il modifie les droits de cette base. Ce script est à vérifier lors du prochain déploiement, dans le journal de `migrate`.

## 10. Risques et points non traités

- **M4 (CSP avec nonces)** : non traité.
  - Pourquoi : imposer des nonces rend toutes les pages dynamiques et casse les pages pré-générées si ce n'est pas testé page par page.
  - Pas de faille connue aujourd'hui : React échappe le contenu.
  - À faire dans une étape dédiée, avec des tests dans le navigateur.
- **M5 (bac à sable de Chromium)** : traité en partie seulement. Chromium reste sans bac à sable dans le conteneur de l'API. La correction complète consiste à déplacer le rendu dans un conteneur dédié, sans secrets.
- **F2 (clés d'exemple)** : non traité. Il faut vérifier manuellement que la clé `APP_ENCRYPTION_KEY` de production est différente de celle du fichier d'exemple.
- **Commissions issues de crédits mixtes** : une commission financée en partie par une recharge remboursée est annulée en entier. Le déclencheur interdit de modifier un montant. Ce choix est prudent pour la plateforme.

## 11. Décisions nécessaires

- Ajouter `APP_DB_USER` et `APP_DB_PASSWORD` dans `.env.production` avant le prochain déploiement. Sans ces variables, Compose refuse de démarrer.
- Valider ou ajuster le délai de 72 h pour les nouveaux moyens de retrait.

## 12. Recommandation pour la suite

1. Déployer, puis lire le journal de `migrate`.
2. Traiter M4 (CSP) et la séparation du rendu PDF.
3. Ensuite, le module KYC demandé par le propriétaire.
