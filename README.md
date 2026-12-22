# CampusConnect

Plateforme web intelligente de vie étudiante : centralisation des événements, conférences, ateliers, billetterie et espace communautaire de l'université.

Projet réalisé dans le cadre du module **Projet réel et management d'équipe** (filière SIIA, S9), Faculté Polydisciplinaire de Khouribga, Université Sultan Moulay Slimane. Encadrant : Pr. H. El Hamdaoui. Année 2026–2027.

## Équipe 6

| Membre | Rôle |
|---|---|
| EL Atoui Taha | Chef de projet |
| Salima Nacir | Product Owner |
| Habyby Zahira | Marketing |
| Salma Zair | UX/UI |
| Moussaif Wassim | Data/AI |
| Mohamed Alaoui | Developer |

## Versions

* **MVP 1** (03/11/2026 – 01/12/2026) : authentification, rôles, catalogue d'événements, recherche, inscriptions, billets QR code, paiements Stripe Checkout, espace communauté et tableaux de bord.
* **MVP 2** (08/12/2026 – 12/01/2027) : Campus AI Assistant (LLM + RAG), recherche intelligente, recommandations.
* **Démonstration finale** : 19/01/2027.

## Documentation technique

* **API REST :** [docs/api.md](docs/api.md)
* **Schéma de base de données :** [docs/bdd.md](docs/bdd.md)

## Structure du dépôt

```text
campusconnect/
├── backend/      # API Django + DRF (apps : accounts, core, communaute)
├── frontend/     # Interface web React + Vite
├── ai/           # Module d'intelligence artificielle (MVP 2)
├── docs/         # Documentation technique (API, BDD, UML, cadrage, maquettes)
└── .github/      # Workflows CI et modèles de Pull Request
```

## Stack technique

* **Backend :** Python 3.12, Django 5.2 LTS, Django REST Framework, PostgreSQL 16 + pgvector, Stripe Checkout.
* **Frontend :** Node.js 24 LTS, React + Vite (JavaScript), `qrcode`, ESLint, Prettier, Vitest + Testing Library.
* **CI/CD :** GitHub Actions (`.github/workflows/ci.yml`).

## Installation

### 1. Cloner le dépôt

```bash
git clone [https://github.com/alaouiimohamed/campusconnect.git](https://github.com/alaouiimohamed/campusconnect.git)
cd campusconnect
git checkout develop
```

### 2. Base de données (au choix)

**Option A – Neon (cloud, sans Docker)**

1. Créer un projet sur [neon.tech](https://neon.tech) (PostgreSQL 16).
2. Copier l'URL de connexion (*Connection string*), avec `?sslmode=require`.
3. Renseigner `DATABASE_URL` dans `backend/.env` (étape 3).

pgvector est disponible sur Neon : la migration `core.0001_enable_pgvector` l'active. Les tests créent une base temporaire `test_<nom>` et nécessitent le droit `CREATEDB`.

**Option B – Docker**

```bash
docker compose up -d
```

URL à mettre dans `backend/.env` :

```env
DATABASE_URL=postgres://campusconnect:campusconnect@localhost:5432/campusconnect
```

### 3. Backend

```bash
cd backend
py -3.12 -m venv .venv                  # macOS/Linux : python3.12 -m venv .venv
.venv\Scripts\activate                  # macOS/Linux : source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                    # renseigner SECRET_KEY, DATABASE_URL et clés Stripe de test
python manage.py migrate
python manage.py createsuperuser        # optionnel : compte ADMIN pour /admin/
python manage.py runserver
```

Vérifier <http://localhost:8000/api/health/> : doit renvoyer `{"status": "ok"}` (ou `503` si la base est injoignable).

Détails des modèles et relations : voir [docs/bdd.md](docs/bdd.md). Endpoints : voir [docs/api.md](docs/api.md).

### 4. Données de test (`seed`)

```bash
cd backend
export SEED_ADMIN_PASSWORD="votre-mot-de-passe-admin"   # PowerShell : $env:SEED_ADMIN_PASSWORD="votre-mot-de-passe-admin"
python manage.py seed --force
python manage.py seed_demo                             # inclut seed_communaute (--reset pour nettoyer)
```

### 5. Frontend

```bash
cd frontend
npm ci
cp .env.example .env                    # VITE_API_URL=http://localhost:8000
npm run dev
```

Ouvrir <http://localhost:5173> : la carte « État de l'API » affiche **ok** lorsque le backend répond.

Routes principales : accueil (`/`), catalogue d'événements, espace communauté (`/communaute`, `/communaute/c/:slug`, `/communaute/publications/:id`) et billets QR code dans « Mes inscriptions ».

### 6. Lancer backend et frontend ensemble

Dans deux terminaux :

```bash
# Terminal 1 – API sur http://localhost:8000
cd backend
.venv\Scripts\activate                  # macOS/Linux : source .venv/bin/activate
python manage.py runserver

# Terminal 2 – Interface sur http://localhost:5173
cd frontend
npm run dev
```

## Tests et qualité

```bash
# Backend
cd backend
ruff check .
black --check .
python manage.py makemigrations --check --dry-run
pytest

# Frontend
cd frontend
npm run lint
npm run format:check                    # npm run format pour corriger
npm test
npm run build
```

## Contribuer

Les règles de branches, de commits et de Pull Requests sont décrites dans [CONTRIBUTING.md](CONTRIBUTING.md).