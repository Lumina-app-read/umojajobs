# Procédure de déploiement de CM-Services sur un VPS Contabo

Cette procédure part d'un VPS Contabo vide. Elle va jusqu'à un site en ligne, sécurisé et sauvegardé. Suivez les étapes dans l'ordre et cochez-les au fur et à mesure.

Des explications techniques complémentaires se trouvent dans `docs/DEPLOIEMENT.md` (architecture, points importants). Les variables sont décrites dans `infrastructure/production.env.example`.

Dans les commandes ci-dessous, remplacez :

- `cm-services.example` par votre nom de domaine ;
- `203.0.113.10` par l'adresse IP de votre VPS (indiquée dans le panneau Contabo) ;
- `deploy` par le nom d'utilisateur que vous choisirez.

---

## 0. Ce qu'il faut avoir avant de commencer

| Élément | Où l'obtenir | Obligatoire |
| --- | --- | --- |
| VPS Contabo sous **Ubuntu 24.04 LTS** | Panneau Contabo, à la commande ou par réinstallation | oui |
| Nom de domaine | Votre registraire (ou Contabo) | oui |
| Compte **Brevo** avec le domaine authentifié | brevo.com > Expéditeurs, domaines | oui |
| Identifiant et clé **SMTP Brevo** | Brevo > SMTP & API | oui |
| Stockage objet : **Contabo Object Storage**, ou Garage sur le VPS | Panneau Contabo > Object Storage | oui (l'un ou l'autre) |
| Clé API et secret de Pulse **Chariow** | Tableau de bord Chariow | non (paiements fermés sans elles) |
| Clé **OpenAI** | platform.openai.com | non (assistant IA fermé sans elle) |
| Accès au dépôt GitHub `Lumina-app-read/umojajobs` | GitHub (dépôt privé : clé de déploiement) | oui |

### Taille du VPS

- **Minimum : 4 vCPU, 8 Go de RAM et 75 Go de SSD ou NVMe.** La construction des images Next.js et NestJS et le Chromium des exports PDF sont gourmands.
- Avec 4 Go de RAM, cela peut fonctionner, mais seulement avec le fichier d'échange de l'étape 2.6.
- Prévoyez de l'espace disque :
  - les images Docker occupent environ 6 Go ;
  - la base de données et Garage, si vous l'utilisez, grandissent avec l'activité.

---

## 1. Nom de domaine (DNS)

Chez votre registraire, créez les enregistrements suivants :

| Type | Nom | Valeur |
| --- | --- | --- |
| A | `@` | `203.0.113.10` |
| A | `www` | `203.0.113.10` (facultatif) |
| AAAA | `@` | adresse IPv6 du VPS (facultatif, indiquée par Contabo) |

Ajoutez ensuite les enregistrements que Brevo demande pour authentifier le domaine : **SPF**, **DKIM** et **DMARC** (Brevo > Expéditeurs, domaines et IP dédiées > Domaines). Sans eux, les emails de vérification et de réinitialisation arrivent en spam.

Pour vérifier que le domaine pointe bien vers le VPS (la propagation peut prendre jusqu'à quelques heures) :

```sh
dig +short cm-services.example
```

La commande doit afficher l'adresse IP du VPS.

---

## 2. Préparer le serveur

### 2.1 Première connexion

Contabo envoie par email le mot de passe `root`. Connectez-vous depuis votre ordinateur :

```sh
ssh root@203.0.113.10
```

### 2.2 Mises à jour et outils de base

```sh
apt update && apt full-upgrade -y
apt install -y ca-certificates curl git ufw fail2ban unattended-upgrades
timedatectl set-timezone Africa/Kinshasa   # ou votre fuseau horaire
dpkg-reconfigure -plow unattended-upgrades # répondre « Oui » : correctifs de sécurité automatiques
```

### 2.3 Utilisateur de déploiement et clé SSH

Sur le serveur, créez l'utilisateur :

```sh
adduser deploy
usermod -aG sudo deploy
```

Sur **votre ordinateur**, générez une clé si vous n'en avez pas, puis copiez-la sur le serveur :

```sh
ssh-keygen -t ed25519
ssh-copy-id deploy@203.0.113.10
```

Vérifiez que `ssh deploy@203.0.113.10` fonctionne **sans mot de passe** avant de passer à la suite.

### 2.4 Sécuriser SSH

Sur le serveur, en tant que `deploy` (avec `sudo`) :

```sh
sudo tee /etc/ssh/sshd_config.d/99-cm-services.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sudo systemctl restart ssh
```

Gardez votre session ouverte. Dans un **second terminal**, vérifiez que `ssh deploy@203.0.113.10` fonctionne toujours avant de fermer la première session.

### 2.5 Pare-feu

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo systemctl enable --now fail2ban
```

Seul Nginx publie des ports (80 et 443). PostgreSQL, Redis, l'API et l'application web restent sur le réseau interne de Docker. Ils ne sont pas joignables depuis Internet, même si Docker contourne UFW pour les ports qu'il publie lui-même.

Si le panneau Contabo propose un pare-feu réseau, appliquez-y les mêmes règles (22, 80 et 443 en entrée).

### 2.6 Fichier d'échange (indispensable avec 4 Go de RAM, conseillé au-delà)

```sh
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 2.7 Docker (dépôt officiel)

```sh
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker deploy
```

Déconnectez-vous et reconnectez-vous pour que le groupe `docker` soit pris en compte, puis vérifiez :

```sh
docker version && docker compose version
```

Limitez la taille des journaux Docker, pour qu'ils ne remplissent pas le disque :

```sh
sudo tee /etc/docker/daemon.json >/dev/null <<'EOF'
{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
EOF
sudo systemctl restart docker
```

### 2.8 Node.js (uniquement avec Garage)

L'initialisation du stockage Garage (étape 6.2) s'exécute avec Node.js sur l'hôte. Avec Contabo Object Storage, cette étape est inutile.

```sh
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
```

---

## 3. Récupérer le code

Le dépôt est privé. Créez sur le serveur une clé réservée à la lecture du dépôt :

```sh
ssh-keygen -t ed25519 -f ~/.ssh/github_cm_services -N ""
cat ~/.ssh/github_cm_services.pub
```

Sur GitHub, ouvrez le dépôt, puis **Settings > Deploy keys > Add deploy key**. Collez la clé publique et laissez « Allow write access » **décoché**.

Déclarez ensuite la clé et clonez le dépôt :

```sh
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/github_cm_services
  IdentitiesOnly yes
EOF
sudo mkdir -p /srv/cm-services && sudo chown deploy:deploy /srv/cm-services
git clone git@github.com:Lumina-app-read/umojajobs.git /srv/cm-services
cd /srv/cm-services
```

Toutes les commandes suivantes se lancent depuis `/srv/cm-services`.

Pour raccourcir les commandes, définissez un alias. Ajoutez-le aussi à `~/.bashrc` pour le garder après une reconnexion :

```sh
echo "alias dc='docker compose -f /srv/cm-services/infrastructure/compose/docker-compose.prod.yml --env-file /srv/cm-services/.env.production'" >> ~/.bashrc
source ~/.bashrc
```

---

## 4. Fichier des variables de production

```sh
cp infrastructure/production.env.example .env.production
chmod 600 .env.production
nano .env.production
```

### 4.1 Générer les secrets

Lancez chaque commande et collez son résultat dans la variable correspondante. Générez **une valeur différente par variable**.

| Variable | Commande |
| --- | --- |
| `POSTGRES_PASSWORD` | `openssl rand -hex 32` |
| `REDIS_PASSWORD` | `openssl rand -hex 32` |
| `APP_DB_PASSWORD` | `openssl rand -hex 32` |
| `INTERNAL_API_TOKEN` | `openssl rand -hex 32` |
| `APP_ENCRYPTION_KEY` | `openssl rand -base64 32` (44 caractères, se termine par `=`) |

> **`APP_ENCRYPTION_KEY` ne doit plus jamais changer** une fois le site en service. Elle chiffre les secrets de double authentification et les coordonnées de retrait. Si vous la perdez ou la modifiez, ces données deviennent illisibles. Conservez-la dans un gestionnaire de mots de passe.

### 4.2 Remplir le reste

| Variable | Valeur |
| --- | --- |
| `SITE_URL` | `https://cm-services.example` (sans barre finale) |
| `SERVER_NAME` | `cm-services.example` |
| `APP_DB_USER` | `cm_app` (laisser tel quel) |
| `SMTP_USER`, `SMTP_PASSWORD` | Identifiant et clé SMTP de Brevo |
| `MAIL_FROM` | `CM-Services <no-reply@cm-services.example>` (adresse du domaine authentifié) |
| `S3_*` | Voir l'étape 4.3 |
| `CHARIOW_*`, `OPENAI_*` | Laisser vide au départ si vous ne les avez pas encore |

Ne modifiez pas les durées de session, de verrouillage ni de délai de retrait, sauf décision de votre part.

### 4.3 Stockage des documents (choisir une option)

**Option A, Contabo Object Storage (recommandée) :**

1. Dans le panneau Contabo, commandez un Object Storage dans la même région que le VPS.
2. Créez un bucket `cm-services-private` et laissez-le **privé** (aucun accès public).
3. Relevez l'adresse S3, la région, l'Access Key et la Secret Key (Object Storage > S3 credentials).
4. Renseignez dans `.env.production` :
   - `S3_ENDPOINT` = l'adresse S3, par exemple `https://<région>.contabostorage.com` (prenez l'adresse exacte affichée par Contabo) ;
   - `S3_REGION` = la région ;
   - `S3_BUCKET` = `cm-services-private` ;
   - `S3_ACCESS_KEY_ID` et `S3_SECRET_ACCESS_KEY` = les clés ;
   - `S3_FORCE_PATH_STYLE` = `true`.
5. Laissez `GARAGE_RPC_SECRET` et `GARAGE_ADMIN_TOKEN` vides.

**Option B, Garage sur le même VPS :**

1. Renseignez dans `.env.production` :

   | Variable | Valeur |
   | --- | --- |
   | `S3_ENDPOINT` | `http://garage:3900` |
   | `S3_REGION` | `garage` |
   | `S3_FORCE_PATH_STYLE` | `true` |
   | `S3_ACCESS_KEY_ID` | `echo GK$(openssl rand -hex 12)` |
   | `S3_SECRET_ACCESS_KEY` | `openssl rand -hex 32` |
   | `GARAGE_RPC_SECRET` | `openssl rand -hex 32` |
   | `GARAGE_ADMIN_TOKEN` | `openssl rand -base64 32` |

2. Ajoutez `--profile garage` à **toutes** les commandes `dc up`, et pensez à sauvegarder les volumes Garage (étape 9).

### 4.4 Vérifier sans afficher les secrets

```sh
grep -E '^[A-Z_]+=$' .env.production
```

La commande liste les variables encore vides. Seules les variables facultatives doivent y apparaître : `CHARIOW_*`, `OPENAI_API_KEY`, `OPENAI_MODEL`, les prix OpenAI, `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, et `GARAGE_*` avec Contabo Object Storage.

---

## 5. Certificat HTTPS (Let's Encrypt)

À faire **avant** le premier démarrage, pendant que le port 80 est encore libre :

```sh
sudo apt install -y certbot
sudo mkdir -p /var/www/acme
sudo certbot certonly --standalone -d cm-services.example --agree-tos -m votre-email@exemple.com --no-eff-email
```

Mettez ensuite en place le renouvellement automatique par Nginx déjà démarré :

```sh
sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh >/dev/null <<'EOF'
#!/bin/sh
docker compose -f /srv/cm-services/infrastructure/compose/docker-compose.prod.yml \
  --env-file /srv/cm-services/.env.production exec -T nginx nginx -s reload
EOF
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo sed -i 's/^authenticator = standalone/authenticator = webroot\nwebroot_path = \/var\/www\/acme/' \
  /etc/letsencrypt/renewal/cm-services.example.conf
```

Le renouvellement sera testé à l'étape 10.

---

## 6. Premier démarrage

### 6.1 Construire et démarrer

```sh
dc up -d --build          # avec Garage : dc --profile garage up -d --build
```

La première construction prend de 10 à 20 minutes. Elle se fait dans cet ordre :

1. PostgreSQL et Redis démarrent.
2. `migrate` applique les migrations, puis crée le rôle restreint `cm_app` de l'API.
3. L'API démarre, puis l'application web, puis Nginx.

Suivez l'avancement :

```sh
dc ps
dc logs -f migrate        # doit finir par « Rôle applicatif « cm_app » prêt »
```

### 6.2 Initialiser Garage (option B uniquement, une seule fois)

```sh
STORAGE_ENV_FILE=.env.production STORAGE_COMPOSE_FILE=infrastructure/compose/docker-compose.prod.yml \
  node scripts/storage-init.mjs
```

### 6.3 Données de référence (une seule fois)

Cette commande charge les pays, les villes, les rôles, les catégories et les paramètres financiers initiaux :

```sh
dc run --rm migrate pnpm exec prisma db seed
```

Ne relancez pas le seed après des modifications faites dans l'administration : il réécrit les fiches pays.

### 6.4 Premier super administrateur

1. Ouvrez `https://cm-services.example/fr` et créez votre compte.
2. Confirmez l'email reçu, ce qui vérifie aussi que Brevo fonctionne.
3. Sur le serveur, donnez-vous le rôle de super administrateur :

   ```sh
   dc run --rm migrate pnpm role:grant votre-email@exemple.com super_admin
   ```

4. Reconnectez-vous sur le site. L'activation de la double authentification est demandée, avec votre mot de passe puis une application comme Google Authenticator ou Aegis.
5. **Conservez les codes de secours** hors ligne.

### 6.5 Paramètres de l'administration

Dans **Administration > Paramètres** et **Finance**, vérifiez les prix, la valeur du crédit, les délais de retenue des commissions et le seuil de retrait. C'est vous qui fixez ces valeurs. Tant que les délais de retenue ne sont pas définis, aucune commission n'est libérée.

### 6.6 Chariow (dès que le compte est prêt)

1. Dans Chariow, créez une Pulse vers `https://cm-services.example/api/v1/payments/chariow/pulse`.
2. Reportez la clé API et le secret de la Pulse dans `CHARIOW_API_KEY` et `CHARIOW_PULSE_SECRET`.
3. Redémarrez l'API :

   ```sh
   dc up -d api
   ```

4. Dans l'administration, associez chaque pack de crédits à son produit Chariow de type **License**.
5. Faites un achat réel de faible montant pour tester. Les crédits n'arrivent qu'après confirmation par le serveur, jamais sur un simple retour du navigateur.

### 6.7 OpenAI (Career Studio)

1. Renseignez `OPENAI_API_KEY`, `OPENAI_MODEL` et les deux prix par million de jetons. Ces prix servent au suivi des coûts.
2. Redémarrez l'API :

   ```sh
   dc up -d api
   ```

---

## 7. Vérifications après le premier démarrage

| Contrôle | Résultat attendu |
| --- | --- |
| `curl -I http://cm-services.example` | `301` vers `https://` |
| `curl https://cm-services.example/api/v1/health/ready` | `{"status":"ok","database":"up","redis":"up"}` |
| `curl -I https://cm-services.example/api/v1/internal/career-exports/x/render-data` | `404` |
| `curl -I https://cm-services.example/fr/print/career-exports/x` | `404` |
| `dc ps` | tous les services `running` ou `healthy` (`migrate` terminé) |
| Administration > Paramètres | services opérationnels, tâches planifiées actives |
| Inscription, email, connexion, double authentification | fonctionnent |
| Export PDF d'un CV (après paiement) | le PDF se télécharge |
| `https://cm-services.example/robots.txt` et `/sitemap.xml` | contenus avec votre domaine |

---

## 8. Mises à jour

À chaque nouvelle version poussée sur `main` :

```sh
cd /srv/cm-services
git pull
dc up -d --build          # avec Garage : dc --profile garage up -d --build
dc logs migrate | tail -20
docker image prune -f
```

Les migrations s'appliquent avant le démarrage de la nouvelle API. Si `migrate` échoue, l'ancienne API continue de tourner. Lisez alors `dc logs migrate` avant toute autre action.

**Avant une mise à jour importante, faites une sauvegarde manuelle** (étape 9.1).

---

## 9. Sauvegardes (à mettre en place dès le premier jour)

### 9.1 Base de données, chaque nuit

```sh
sudo mkdir -p /srv/backups && sudo chown deploy:deploy /srv/backups
cat > /srv/cm-services/backup.sh <<'EOF'
#!/bin/sh
set -eu
cd /srv/cm-services
docker compose -f infrastructure/compose/docker-compose.prod.yml --env-file .env.production exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > /srv/backups/db-$(date +%F).dump
find /srv/backups -name 'db-*.dump' -mtime +14 -delete
EOF
chmod 700 /srv/cm-services/backup.sh
(crontab -l 2>/dev/null; echo "30 2 * * * /srv/cm-services/backup.sh") | crontab -
```

Le fichier `backup.sh` n'est pas versionné : il reste sur le serveur.

### 9.2 Copie hors du serveur (obligatoire)

Une sauvegarde qui reste sur le VPS ne protège ni d'une panne ni d'une erreur de manipulation. Copiez chaque jour `/srv/backups` vers un autre emplacement, par exemple avec `rclone`, vers un **bucket différent** de celui des documents, ou vers votre ordinateur avec `scp`.

Contabo propose aussi des sauvegardes automatiques du VPS en option payante. Elles sont utiles, mais ne remplacent pas les copies de la base.

### 9.3 Documents et secrets

| Élément | Comment le sauvegarder |
| --- | --- |
| Contabo Object Storage | Les documents y sont déjà hors du VPS. Activez le versionnage du bucket si Contabo le propose. |
| Garage | Sauvegardez les volumes `umoja_garage-meta` et `umoja_garage-data` (le projet Compose s’appelle `umoja`) (`docker volume inspect` donne leur emplacement). |
| `.env.production` | Une copie chiffrée hors du serveur, dans un gestionnaire de mots de passe. Sans `APP_ENCRYPTION_KEY`, les doubles authentifications et les coordonnées de retrait sont perdues. |

### 9.4 Tester la restauration (une fois par trimestre)

```sh
dc exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" restauration_test'
dc exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d restauration_test' < /srv/backups/db-AAAA-MM-JJ.dump
dc exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" restauration_test'
```

---

## 10. Contrôles réguliers

| Fréquence | Action |
| --- | --- |
| Chaque semaine | `df -h` (espace disque), `dc ps`, Administration > Journal de sécurité |
| Chaque mois | `sudo certbot renew --dry-run` (test du renouvellement HTTPS), `sudo apt update && sudo apt full-upgrade` puis redémarrage si demandé |
| À chaque alerte | Lire `dc logs --tail 200 api` |

---

## 11. Dépannage

| Symptôme | Cause probable et solution |
| --- | --- |
| `APP_DB_USER manquant` au démarrage | La variable est absente de `.env.production` : voir l'étape 4. |
| `migrate` s'arrête sur une erreur de mot de passe | Le mot de passe contient un caractère spécial : utilisez uniquement `openssl rand -hex 32`. |
| Nginx ne démarre pas (certificat introuvable) | L'étape 5 n'a pas été faite, ou `SERVER_NAME` ne correspond pas au domaine du certificat. |
| Emails non reçus | Vérifiez le domaine dans Brevo (SPF, DKIM), `SMTP_USER` et `SMTP_PASSWORD`, puis `dc logs api \| grep -i mail`. |
| Exports PDF en échec | Mémoire insuffisante : ajoutez le fichier d'échange (2.6) ou passez à un VPS plus grand. |
| La construction est tuée (`Killed`) | Même cause : ajoutez de l'échange, puis relancez `dc up -d --build`. |
| Paiement payé mais sans crédits | Vérifiez l'adresse de la Pulse et `CHARIOW_PULSE_SECRET`. La réconciliation relit les ventes toutes les 5 minutes. |

---

## 12. Récapitulatif de mise en production

- [ ] VPS Ubuntu 24.04, utilisateur `deploy`, SSH par clé, root et mots de passe désactivés.
- [ ] Pare-feu UFW (22, 80, 443) et fail2ban actifs, mises à jour automatiques.
- [ ] Docker et Compose installés, journaux limités, fichier d'échange en place.
- [ ] DNS A (et AAAA) vers le VPS, SPF, DKIM et DMARC Brevo.
- [ ] Dépôt cloné dans `/srv/cm-services` avec une clé de déploiement en lecture seule.
- [ ] `.env.production` complet (droits 600), secrets générés, copie hors du serveur.
- [ ] Stockage : bucket Contabo privé, ou Garage initialisé.
- [ ] Certificat Let's Encrypt et renouvellement automatique.
- [ ] `dc up -d --build` réussi, `migrate` terminé avec « Rôle applicatif prêt ».
- [ ] Seed lancé une fois, super administrateur créé avec double authentification.
- [ ] Paramètres financiers vérifiés dans l'administration.
- [ ] Chariow : Pulse, clés et produits License, puis un achat de test.
- [ ] OpenAI configuré, si le Career Studio IA est ouvert.
- [ ] Vérifications de l'étape 7 passées.
- [ ] Sauvegarde nocturne, copie hors du serveur et restauration testée.
