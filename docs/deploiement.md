# Déploiement : Vercel + Neon (gratuit)

| Partie | Hébergement | Dossier |
|---|---|---|
| Base PostgreSQL + pgvector | Neon (offre gratuite) | — |
| API Django | Vercel, projet `synapse-fpk-api` | `backend/` |
| Site React (Vite) | **Cloudflare Pages**, projet `synapse-fpk` → <https://synapse-fpk.pages.dev> (copie de secours sur Vercel : `synapse-fpk.vercel.app`) | `frontend/` |

Les deux projets Vercel sont sur l'offre gratuite **Hobby** (usage non
commercial). Vercel détecte Django grâce à `manage.py`, lit
`WSGI_APPLICATION` et lance `collectstatic` lui-même (`STATIC_ROOT` est
défini) : pas de serveur à gérer, pas de mise en veille.

## 1. Base Neon

1. Créer un projet sur <https://console.neon.tech> (région la plus proche,
   par exemple Europe).
2. Copier l'URL de connexion **avec pooling** (hôte en `-pooler`), avec
   `?sslmode=require`.
3. Appliquer les migrations depuis son poste (l'extension pgvector est créée
   par la migration `core.0001`) :

   ```bash
   cd backend
   DATABASE_URL="postgresql://…-pooler….neon.tech/neondb?sslmode=require" \
     python manage.py migrate
   ```

4. (Facultatif) Données de démonstration : `python manage.py seed_demo`.
   ⚠️ Elles créent des comptes au mot de passe connu, dont un
   administrateur : à éviter sur une base ouverte au public, ou changer ces
   mots de passe aussitôt.

## 2. API Django sur Vercel

```bash
npx vercel@latest login
cd backend
npx vercel@latest link        # nouveau projet : synapse-fpk-api
```

Variables d'environnement (Project Settings → Environment Variables, ou
`npx vercel env add <NOM> production`) :

| Variable | Valeur |
|---|---|
| `SECRET_KEY` | nouvelle clé : `python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"` |
| `DEBUG` | `False` |
| `DATABASE_URL` | URL Neon avec pooling (étape 1) |
| `DB_CONN_MAX_AGE` | `0` (une connexion par requête : adapté aux fonctions) |
| `ALLOWED_HOSTS` | `synapse-fpk-api.vercel.app` (le domaine de l'API) |
| `CSRF_TRUSTED_ORIGINS` | `https://synapse-fpk-api.vercel.app` |
| `CORS_ALLOWED_ORIGINS` | `https://synapse-fpk.vercel.app` (le domaine du site) |
| `FRONTEND_URL` | `https://synapse-fpk.vercel.app` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | facultatif (paiements) |

Puis : `npx vercel@latest --prod`. Vérifier `https://<api>/api/health/`.

## 3. Site React sur Vercel

```bash
cd frontend
npx vercel@latest link        # nouveau projet : synapse-fpk
npx vercel@latest env add VITE_API_URL production   # https://synapse-fpk-api.vercel.app
npx vercel@latest --prod
```

`frontend/vercel.json` renvoie toutes les routes vers `index.html` (routage
React). `VITE_API_URL` est lue **au build** : la redéployer après chaque
changement.

## Site sur Cloudflare Pages (adresse principale)

Pages n'héberge que le site statique ; l'API reste sur Vercel. Depuis un
dossier **hors du projet** (sinon wrangler « configure » Vite et ajoute
`wrangler` au package.json) :

```bash
# 1. Construire le site, pointé vers l'API, sans l'outil de test local
cd frontend
VITE_API_URL=https://synapse-fpk-api.vercel.app npx vite build
rm -f dist/__qa-login.html          # indispensable : voir plus bas

# 2. Publier (connexion unique : npx wrangler@latest login)
cd /un/dossier/hors/du/projet
npx wrangler@latest pages deploy /chemin/vers/frontend/dist   --project-name synapse-fpk --branch main
```

Pages renvoie automatiquement `index.html` pour les routes du site
(`/communaute`, `/evenements/5`…). Côté API : `CORS_ALLOWED_ORIGINS` contient
`https://synapse-fpk.pages.dev` et `FRONTEND_URL` vaut cette adresse (retour
après un paiement Stripe).

Le projet a été créé une fois avec `wrangler pages project create synapse-fpk
--production-branch main --force` : `--force` crée un projet Pages classique
(adresse `*.pages.dev`) au lieu de passer par Workers ; il n'est plus
nécessaire ensuite.

## Configuration Vercel de l'API

- `backend/vercel.json` déclare `"framework": "django"` (sans lui, un projet
  créé en ligne de commande reste sur « Other » et rien n'est construit) et
  place la fonction à Francfort (`fra1`), au plus près de la base Neon
  (eu-central-1).
- `backend/.vercelignore` exclut `pyproject.toml` : ce fichier ne contient
  que la configuration de black, ruff et pytest (pas de table `[project]`),
  et Vercel l'utiliserait sinon à la place de `requirements.txt` pour
  installer les dépendances.

## Fichiers exclus de l'envoi

`backend/.vercelignore` et `frontend/.vercelignore` excluent les secrets
(`.env`), les environnements locaux et les caches, ainsi que
`frontend/public/__qa-login.html` : cet outil de test local enregistre un
jeton passé dans l'URL et redirige vers n'importe quelle adresse ; il ne doit
jamais être publié.

## Limites à connaître

- Neon gratuit : 1 Go de stockage par projet ; au-delà, les écritures qui
  augmentent la taille échouent.
- Vercel Hobby : usage non commercial ; une fonction par requête (démarrage
  à froid possible après une période sans trafic).
- Paiements Stripe : déclarer le webhook
  `https://<api>/api/paiements/stripe/webhook/` dans le tableau de bord
  Stripe.

## Déploiement automatique (branche `staging`)

Le workflow `.github/workflows/deploy-staging.yml` se lance à chaque push sur
`staging` (ou à la main : Actions → « Déploiement staging » → *Run
workflow*). Étapes :

1. tests complets (`ci.yml`) : rien n'est mis en ligne s'ils échouent ;
2. migrations de la base Neon, si `NEON_DATABASE_URL` est défini ;
3. API → projet Vercel existant (même adresse) ;
4. site → projet Cloudflare Pages existant (même adresse), après l'API.

Les adresses ne changent pas : le workflow publie dans les projets déjà
créés. Il ne se déclenche que sur `staging` ; `develop` et `main` ne
déploient rien.

### Secrets à ajouter (une seule fois, par le propriétaire du dépôt)

*Settings → Secrets and variables → Actions → New repository secret* :

| Secret | Où le trouver |
|---|---|
| `VERCEL_TOKEN` | vercel.com → *Account Settings → Tokens → Create*, portée : le compte qui possède les projets |
| `VERCEL_ORG_ID` | `orgId` dans `backend/.vercel/project.json` (après `npx vercel link`), ou *Team Settings → General → Team ID* |
| `VERCEL_PROJECT_ID` | `projectId` du projet **API** dans `backend/.vercel/project.json`, ou *Project Settings → General → Project ID* |
| `CLOUDFLARE_API_TOKEN` | dash.cloudflare.com → *My Profile → API Tokens → Create Token → Custom token*, permission **Account → Cloudflare Pages → Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | dash.cloudflare.com → *Workers & Pages*, colonne de droite (*Account ID*) |
| `NEON_DATABASE_URL` | facultatif : l'URL Neon (même valeur que `DATABASE_URL` dans Vercel), pour lancer les migrations |

Variable facultative (*Variables*, pas *Secrets*) : `VITE_API_URL`, si l'API
change d'adresse (par défaut `https://synapse-fpk-api.vercel.app`).

Tant qu'un secret manque, l'étape correspondante est **ignorée avec un
avertissement** (le workflow reste vert) : on peut pousser sur `staging` sans
risque avant la configuration.

> Les jetons donnent le droit de déployer sur ces projets : les créer avec la
> permission minimale indiquée, et les révoquer si on les partage par erreur.
