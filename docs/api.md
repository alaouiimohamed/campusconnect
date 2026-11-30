# API CampusConnect

Base : `http://localhost:8000/api/` en local. Toutes les requêtes et réponses sont en JSON
(`Content-Type: application/json`). Les messages d'erreur sont en français.

| Méthode | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/health/` | Non | État de l'API et de la base |
| POST | `/api/auth/register/` | Non | Création de compte (US01) |
| POST | `/api/auth/login/` | Non | Connexion : jetons JWT + utilisateur (US02) |
| POST | `/api/auth/refresh/` | Non | Nouveau jeton d'accès (US02) |
| POST | `/api/auth/logout/` | Non | Déconnexion : jeton de rafraîchissement en liste noire (US02) |
| GET | `/api/auth/me/` | **Oui** | Utilisateur connecté (US02) |
| GET | `/api/evenements/` | Non | Catalogue public des événements (US04) |
| POST | `/api/evenements/` | **Oui** (ORGANISATEUR, PROFESSEUR) | Création d'un événement (US07) |
| GET | `/api/evenements/en-attente/` | **Oui** (ADMIN) | Liste des événements à valider (US14) |
| GET | `/api/evenements/<id>/` | Non si public (`PUBLIE`, `COMPLET`, `EN_COURS`, `TERMINE`), sinon **Oui** (organisateur ou ADMIN) | Détail d'un événement (US08 / US14) |
| PATCH | `/api/evenements/<id>/` | **Oui** (organisateur de l'événement) | Modification d'un événement (US08) |
| POST | `/api/evenements/<id>/validation/` | **Oui** (ADMIN) | Validation ou refus d'un événement en attente (US14) |
| POST | `/api/evenements/<id>/inscription/` | **Oui** (ETUDIANT) | Inscription à un événement (US09) |
| GET | `/api/inscriptions/mes/` | **Oui** (ETUDIANT) | Inscriptions de l'étudiant connecté (US09) |
| GET | `/api/categories/` | Non | Liste des catégories |
| POST | `/api/categories/` | **Oui** (ADMIN) | Créer une catégorie (US15) |
| GET | `/api/categories/<id>/` | Non | Consulter une catégorie |
| PATCH/PUT | `/api/categories/<id>/` | **Oui** (ADMIN) | Modifier une catégorie (US15) |
| DELETE | `/api/categories/<id>/` | **Oui** (ADMIN) | Supprimer une catégorie (US15) |

---

## Authentification (US02)

L'API utilise des jetons **JWT** (`djangorestframework-simplejwt`) :

- **jeton d'accès** (`access`) : valable **15 minutes** (`JWT_ACCESS_TOKEN_LIFETIME_MINUTES`),
  à envoyer dans l'en-tête de chaque requête protégée :
  `Authorization: Bearer <access>` ;
- **jeton de rafraîchissement** (`refresh`) : valable **1 jour** (`JWT_REFRESH_TOKEN_LIFETIME_DAYS`),
  sert uniquement à obtenir un nouveau jeton d'accès (`/api/auth/refresh/`) ;
- **rotation** : chaque rafraîchissement renvoie aussi un nouveau `refresh` ; l'ancien passe en
  **liste noire** et ne peut plus servir. Le client doit donc toujours garder le dernier `refresh` reçu.

Sur un endpoint protégé, une requête sans jeton, avec un jeton invalide ou expiré, ou pour un
compte désactivé, reçoit `401 Unauthorized`.

---

## POST `/api/auth/register/` – Créer un compte (US01)

Crée un compte depuis l'espace étudiant (`/inscription`) ou l'espace organisateur
(`/organisateur/inscription`). Accessible **sans authentification**.

### Corps de la requête

| Champ | Type | Obligatoire | Règles |
|---|---|---|---|
| `first_name` | string | oui | Prénom, non vide, 150 caractères max. |
| `last_name` | string | oui | Nom, non vide, 150 caractères max. |
| `email` | string | oui | Email valide, **unique sans tenir compte des majuscules**, enregistré en minuscules. Sert d'identifiant de connexion. |
| `password` | string | oui | Validé par les `AUTH_PASSWORD_VALIDATORS` de Django : 8 caractères min., pas trop courant, pas uniquement numérique, pas trop proche du nom ou de l'email. |
| `password_confirm` | string | oui | Doit être identique à `password`. |
| `role` | string | non | `ETUDIANT` (par défaut) ou `ORGANISATEUR`. Toute autre valeur (y compris `PROFESSEUR`, `ADMIN`, minuscules, chaîne vide, `null`) → `400`. |
| `organisation` | string | si `role` = `ORGANISATEUR` | Nom de l'organisation ou de l'université, non vide, 150 caractères max., espaces autour retirés. Ignoré pour un étudiant. Jamais renvoyé dans la réponse. |

Règles de sécurité :

- Le mot de passe est haché (`set_password`, PBKDF2) et **n'est jamais renvoyé**.
- Seuls les rôles `ETUDIANT` et `ORGANISATEUR` peuvent être choisis à l'inscription.
  `PROFESSEUR` et `ADMIN` ne sont attribués que par un administrateur (US03).
- Pour un `ORGANISATEUR`, le compte et son profil `core.Organisateur` (champ `organisation`)
  sont créés **dans la même transaction** : si l'un échoue, rien n'est enregistré.
  Les événements d'un organisateur ne sont publiés qu'après validation par l'administrateur.
- Limite de **10 inscriptions par heure et par adresse IP** (variable `REGISTER_THROTTLE_RATE`).
  Au-delà : `429 Too Many Requests`.

Rôles possibles : `ETUDIANT` (défaut), `ORGANISATEUR`, `PROFESSEUR`, `ADMIN`.

### Exemple de requête (étudiant)

```http
POST /api/auth/register/
Content-Type: application/json

{
  "first_name": "Amina",
  "last_name": "Benali",
  "email": "Amina.Benali@example.com",
  "password": "Campus-Connect-2026!",
  "password_confirm": "Campus-Connect-2026!"
}