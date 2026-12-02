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
| GET | `/api/evenements/` | Non | Catalogue public des événements, filtres et recherche (US04 / US06) |
| POST | `/api/evenements/` | **Oui** (ORGANISATEUR, PROFESSEUR) | Création d'un événement (US07) |
| GET | `/api/evenements/en-attente/` | **Oui** (ADMIN) | Liste des événements à valider (US14) |
| GET | `/api/evenements/<id>/` | Non si public (`PUBLIE`, `COMPLET`, `EN_COURS`, `TERMINE`), sinon **Oui** (organisateur ou ADMIN) | Détail d'un événement (US08 / US14) |
| PATCH | `/api/evenements/<id>/` | **Oui** (organisateur de l'événement) | Modification d'un événement (US08) |
| POST | `/api/evenements/<id>/validation/` | **Oui** (ADMIN) | Validation ou refus d'un événement en attente (US14) |
| GET | `/api/evenements/<id>/participants/` | **Oui** (organisateur de l'événement) | Liste des participants et nombre d'inscrits (US11) |
| POST | `/api/evenements/<id>/inscription/` | **Oui** (ETUDIANT) | Inscription à un événement (US09) |
| DELETE | `/api/evenements/<id>/inscription/` | **Oui** (ETUDIANT) | Annulation de son inscription (US10) |
| GET | `/api/evenements/mes/` | **Oui** (ORGANISATEUR, PROFESSEUR) | Événements de l'organisateur connecté |
| POST | `/api/evenements/` | **Oui** (ORGANISATEUR, PROFESSEUR) | Création d'un événement (US07) |
| GET | `/api/evenements/<id>/` | Non si public (`PUBLIE`, `COMPLET`, `EN_COURS`, `TERMINE`), sinon **Oui** (organisateur de l'événement) | Détail d'un événement (US08) |
| PATCH | `/api/evenements/<id>/` | **Oui** (organisateur de l'événement) | Modification d'un événement (US08) |
| POST | `/api/evenements/<id>/inscription/` | **Oui** (ETUDIANT) | Inscription à un événement (US09) |
| DELETE | `/api/evenements/<id>/inscription/` | **Oui** (ETUDIANT) | Annulation de son inscription (US10) |
| GET | `/api/evenements/en-attente/` | **Oui** (ADMIN) | Événements en attente de validation (US14) |
| POST | `/api/evenements/<id>/validation/` | **Oui** (ADMIN) | Valider ou refuser un événement (US14) |
| GET | `/api/inscriptions/mes/` | **Oui** (ETUDIANT) | Inscriptions de l'étudiant connecté (US09) |
| GET | `/api/categories/` | Non | Liste des catégories |
| POST | `/api/categories/` | **Oui** (ADMIN) | Créer une catégorie (US15) |
| GET | `/api/categories/<id>/` | Non | Consulter une catégorie |
| PATCH/PUT | `/api/categories/<id>/` | **Oui** (ADMIN) | Modifier une catégorie (US15) |
| DELETE | `/api/categories/<id>/` | **Oui** (ADMIN) | Supprimer une catégorie (US15) |

---
## GET `/api/evenements/` – Catalogue des événements (US04 / US06)

Accessible **sans authentification**. Retourne les événements visibles du catalogue, triés par
`date_debut` croissante (puis `id`) et paginés.

Règles de visibilité :

| Statut | Catalogue par défaut | Avec `?passes=1` |
|---|---|---|
| `PUBLIE`, `COMPLET`, `EN_COURS` | Affiché | Masqué |
| `TERMINE` | Masqué | Affiché |
| `BROUILLON`, `EN_ATTENTE`, `ANNULE` | Jamais affiché | Jamais affiché |

Calcul de `places_restantes` (le même que pour `GET /api/evenements/<id>/`) :

- vaut `null` si `capacite` n'est pas définie ;
- sinon vaut `max(0, capacite - inscriptions confirmées)` (les inscriptions `LISTE_ATTENTE` et
  `ANNULEE` ne sont pas décomptées), y compris pour un événement `COMPLET` : si sa capacité
  augmente, la valeur peut être supérieure à `0`. Le frontend affiche « Complet » dès que le
  statut est `COMPLET` ou que `places_restantes` vaut `0`.

### Paramètres de requête

Tous les filtres sont combinables.

| Paramètre | Type | Défaut | Description |
|---|---|---|---|
| `categorie` | entier | - | Filtre par identifiant de catégorie. Une valeur non numérique renvoie une liste vide. |
| `lieu` | string | - | Filtre insensible à la casse sur le lieu. |
| `date` | string (`YYYY-MM-DD`) | - | Filtre les événements qui commencent à cette date (`400` si format invalide). |
| `date_debut` | string (`YYYY-MM-DD`) | - | Filtre les événements commençant à cette date ou après (`400` si format invalide). |
| `date_fin` | string (`YYYY-MM-DD`) | - | Filtre les événements commençant à cette date ou avant (`400` si format invalide). |
| `recherche` (ou `q`) | string | - | Recherche insensible à la casse dans `titre`, `description` et `lieu`. |
| `passes` | string | - | `1`, `true` ou `oui` pour afficher uniquement les événements `TERMINE`. |
| `page` | entier | `1` | Numéro de page. |
| `page_size` | entier | `12` | Nombre d'éléments par page (maximum `50`). |

### Exemple de requête

```http
GET /api/evenements/?categorie=1&lieu=Amphi&date_debut=2027-03-01&date_fin=2027-03-31&recherche=IA&page=1&page_size=12
```

### `400 Bad Request`

Date invalide pour `date`, `date_debut` ou `date_fin` :

```json
{ "date": ["Date invalide : utilisez le format YYYY-MM-DD."] }
```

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
```

Sans `role`, le compte est `ETUDIANT`.

### Exemple de requête (organisateur)

```http
POST /api/auth/register/
Content-Type: application/json

{
  "first_name": "Youssef",
  "last_name": "Alami",
  "email": "contact@bde-fpk.org",
  "password": "Campus-Connect-2026!",
  "password_confirm": "Campus-Connect-2026!",
  "role": "ORGANISATEUR",
  "organisation": "BDE de la FPK"
}
```

### `201 Created`

```json
{
  "id": 1,
  "first_name": "Amina",
  "last_name": "Benali",
  "email": "amina.benali@example.com",
  "role": "ETUDIANT"
}
```

Pour un organisateur, `role` vaut `"ORGANISATEUR"` ; `organisation` n'est pas renvoyé.

### `400 Bad Request`

Les erreurs sont regroupées par champ, chaque champ ayant une liste de messages.

Champs manquants :

```json
{
  "first_name": ["Ce champ est obligatoire."],
  "last_name": ["Ce champ est obligatoire."],
  "email": ["Ce champ est obligatoire."],
  "password": ["Ce champ est obligatoire."],
  "password_confirm": ["Ce champ est obligatoire."]
}
```

Champ vide : `{"first_name": ["Ce champ ne peut pas être vide."]}`

Email invalide : `{"email": ["Saisissez une adresse email valide."]}`

Email déjà utilisé (y compris avec d'autres majuscules) :

```json
{ "email": ["Un compte existe déjà avec cette adresse email."] }
```

Rôle non autorisé ou inconnu :

```json
{ "role": ["Rôle invalide : choisissez ETUDIANT ou ORGANISATEUR."] }
```

Organisateur sans organisation : `{"organisation": ["Ce champ est obligatoire."]}`
(ou `"Ce champ ne peut pas être vide."` si la valeur est vide, `"Ce champ ne doit pas dépasser 150 caractères."` au-delà).

Mots de passe différents :

```json
{ "password_confirm": ["Les mots de passe ne correspondent pas."] }
```

Mot de passe trop faible (messages des validateurs Django) :

```json
{
  "password": [
    "Ce mot de passe est trop court. Il doit contenir au minimum 8 caractères.",
    "Ce mot de passe est trop courant.",
    "Ce mot de passe est entièrement numérique."
  ]
}
```

### `429 Too Many Requests`

```json
{ "detail": "Requête ralentie. Disponible à nouveau dans 3599 secondes." }
```

(Le texte exact est fourni par Django REST Framework.)

---

## POST `/api/auth/login/` – Se connecter (US02)

Accessible **sans authentification**. L'email n'est pas sensible aux majuscules.

Règles de sécurité :

- Email inconnu, mauvais mot de passe ou **compte inactif** : même réponse `401`
  « Identifiants invalides. », pour ne pas révéler quels comptes existent.
- Limite de **5 tentatives par minute et par adresse IP** (variable `LOGIN_THROTTLE_RATE`),
  réussies ou non. Au-delà : `429 Too Many Requests`.

### Exemple de requête

```http
POST /api/auth/login/
Content-Type: application/json

{
  "email": "amina.benali@example.com",
  "password": "Campus-Connect-2026!"
}
```

### `200 OK`

```json
{
  "access": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "first_name": "Amina",
    "last_name": "Benali",
    "email": "amina.benali@example.com",
    "role": "ETUDIANT"
  }
}
```

### `401 Unauthorized`

```json
{ "detail": "Identifiants invalides." }
```

### `400 Bad Request`

Champ manquant : `{"email": ["Ce champ est obligatoire."], "password": ["Ce champ est obligatoire."]}`

### `429 Too Many Requests`

```json
{ "detail": "Requête ralentie. Disponible à nouveau dans 59 secondes." }
```

---

## POST `/api/auth/refresh/` – Nouveau jeton d'accès (US02)

Accessible **sans authentification** : le jeton de rafraîchissement sert de preuve.

### Exemple de requête

```http
POST /api/auth/refresh/
Content-Type: application/json

{ "refresh": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
```

### `200 OK`

Rotation : un nouveau `refresh` est renvoyé, l'ancien est mis en liste noire.

```json
{
  "access": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

### `401 Unauthorized`

Jeton invalide, expiré, déjà utilisé (rotation) ou mis en liste noire (déconnexion) :

```json
{ "detail": "Token is invalid", "code": "token_not_valid" }
```

Le texte de `detail` est fourni **en anglais** par `djangorestframework-simplejwt` et varie selon
le cas (jeton invalide, expiré, en liste noire). Le client doit se fier au statut `401` et au
code `token_not_valid`, pas au texte.

---

## POST `/api/auth/logout/` – Se déconnecter (US02)

Met le jeton de rafraîchissement en liste noire : il ne peut plus servir à obtenir de jeton
d'accès. Accessible **sans authentification**, pour pouvoir se déconnecter même quand le jeton
d'accès a expiré. Le jeton d'accès en cours reste valable jusqu'à son expiration (15 minutes
au plus) : le client doit le supprimer de son côté.

### Exemple de requête

```http
POST /api/auth/logout/
Content-Type: application/json

{ "refresh": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
```

### `200 OK`

```json
{}
```

### Erreurs

- `400 Bad Request` si `refresh` est absent : `{"refresh": ["Ce champ est obligatoire."]}`
- `401 Unauthorized` si le jeton est invalide, expiré ou déjà en liste noire
  (même corps que pour `/api/auth/refresh/`).

---

## GET `/api/auth/me/` – Utilisateur connecté (US02)

**Authentification requise.**

### Exemple de requête

```http
GET /api/auth/me/
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### `200 OK`

```json
{
  "id": 1,
  "first_name": "Amina",
  "last_name": "Benali",
  "email": "amina.benali@example.com",
  "role": "ETUDIANT"
}
```

### `401 Unauthorized`

Sans jeton (en-tête de réponse `WWW-Authenticate: Bearer realm="api"`) :

```json
{ "detail": "Informations d'authentification non fournies." }
```

Jeton invalide ou expiré, ou jeton de rafraîchissement utilisé à la place du jeton d'accès :

```json
{
  "detail": "Le type de jeton fourni n'est pas valide",
  "code": "token_not_valid",
  "messages": [
    { "token_class": "AccessToken", "token_type": "access", "message": "Token is invalid" }
  ]
}
```

(Corps fourni par `djangorestframework-simplejwt` ; se fier au code `token_not_valid`.)

---

## Catégories (US15)

Les catégories sont utilisées pour classifier les événements. La migration initiale crée
automatiquement cinq catégories par défaut :

- Conférence
- Atelier
- Compétition
- Culture
- Associatif

La liste complète est accessible publiquement. La création, la modification et la suppression
sont réservées aux utilisateurs ayant le rôle `ADMIN`.

### Modèle d'une catégorie

| Champ | Type | Obligatoire | Règles |
|---|---|---|---|
| `nom` | string | oui | Entre 1 et 100 caractères, unique sans tenir compte de la casse. |
| `description` | string | non | 255 caractères maximum ; chaîne vide autorisée. |
| `abrv` | string | non | 50 caractères maximum ; chaîne vide autorisée. |

Les espaces autour de `nom`, `description` et `abrv` sont supprimés.

### `GET /api/categories/`

Accessible sans authentification. Retourne les catégories triées par nom.

```json
[
  {
    "id": 1,
    "nom": "Conférence",
    "description": "",
    "abrv": "CONF"
  }
]
```

### `POST /api/categories/`

Réservé aux administrateurs.

```http
POST /api/categories/
Authorization: Bearer <access>
Content-Type: application/json

{
  "nom": "Informatique",
  "description": "Événements liés aux technologies",
  "abrv": "IT"
}
```

`201 Created` :

```json
{
  "id": 6,
  "nom": "Informatique",
  "description": "Événements liés aux technologies",
  "abrv": "IT"
}
```

### `GET /api/categories/<id>/`

Accessible sans authentification.

```json
{
  "id": 6,
  "nom": "Informatique",
  "description": "Événements liés aux technologies",
  "abrv": "IT"
}
```

### `PATCH /api/categories/<id>/`

Réservé aux administrateurs. Permet une modification partielle.

```json
{
  "description": "Conférences, ateliers et compétitions autour de l'informatique"
}
```

### `PUT /api/categories/<id>/`

Réservé aux administrateurs. Tous les champs modifiables doivent être fournis.

### `DELETE /api/categories/<id>/`

Réservé aux administrateurs. Retourne `204 No Content`.

Une catégorie utilisée par au moins un événement (quel que soit son statut) ne peut pas
être supprimée : l'API répond `409 Conflict` et la catégorie reste inchangée.

### Erreurs

- `400 Bad Request` pour un nom vide :
  `{"nom": ["Ce champ ne peut pas être vide."]}`
- `400 Bad Request` pour un nom déjà utilisé, avec ou sans majuscules :
  `{"nom": ["Une catégorie existe déjà avec ce nom."]}`
- `400 Bad Request` pour un champ trop long :
  `{"nom": ["Ce champ ne doit pas dépasser 100 caractères."]}`
- `401 Unauthorized` pour une modification ou suppression sans jeton valide.
- `403 Forbidden` pour un utilisateur authentifié qui n'est pas administrateur :
  `{"detail": "Seuls les administrateurs peuvent gérer les catégories."}`
- `404 Not Found` lorsque l'identifiant de catégorie n'existe pas.
- `409 Conflict` pour la suppression d'une catégorie utilisée par au moins un événement :
  `{"detail": "Impossible de supprimer cette catégorie : elle est utilisée par au moins un événement."}`

---

## GET `/api/evenements/` – Catalogue des événements, filtres et recherche (US04 / US06)

Accessible **sans authentification**. Retourne les événements visibles du catalogue, triés par
`date_debut` croissante (puis `id`) et paginés.

Règles de visibilité :

| Statut | Catalogue par défaut | Avec `?passes=1` |
|---|---|---|
| `PUBLIE`, `COMPLET`, `EN_COURS` | Affiché | Masqué |
| `TERMINE` | Masqué | Affiché |
| `BROUILLON`, `EN_ATTENTE`, `ANNULE` | Jamais affiché | Jamais affiché |

Calcul de `places_restantes` (le même que pour `GET /api/evenements/<id>/`) :

- vaut `null` si `capacite` n'est pas définie ;
- sinon vaut `max(0, capacite - inscriptions confirmées)` (les inscriptions `LISTE_ATTENTE` et
  `ANNULEE` ne sont pas décomptées), y compris pour un événement `COMPLET` : si sa capacité
  augmente, la valeur peut être supérieure à `0`. Le frontend affiche « Complet » dès que le
  statut est `COMPLET` ou que `places_restantes` vaut `0`.

### Paramètres de requête

Tous les filtres sont combinables.

| Paramètre | Type | Défaut | Description |
|---|---|---|---|
| `categorie` | entier | - | Filtre par identifiant de catégorie. Une valeur non numérique renvoie une liste vide. |
| `lieu` | string | - | Filtre insensible à la casse sur le lieu. |
| `date` | string (`YYYY-MM-DD`) | - | Filtre les événements qui commencent à cette date (`400` si format invalide). |
| `date_debut` | string (`YYYY-MM-DD`) | - | Filtre les événements commençant à cette date ou après (`400` si format invalide). |
| `date_fin` | string (`YYYY-MM-DD`) | - | Filtre les événements commençant à cette date ou avant (`400` si format invalide). |
| `recherche` (ou `q`) | string | - | Recherche insensible à la casse dans `titre`, `description` et `lieu`. |
| `passes` | string | - | `1`, `true` ou `oui` pour afficher uniquement les événements `TERMINE`. |
| `page` | entier | `1` | Numéro de page. |
| `page_size` | entier | `12` | Nombre d'éléments par page (maximum `50`). |

### Exemple de requête

```http
GET /api/evenements/?categorie=1&lieu=Amphi&date_debut=2027-03-01&date_fin=2027-03-31&recherche=IA&page=1&page_size=12
```

### `400 Bad Request`

Date invalide pour `date`, `date_debut` ou `date_fin` :

```json
{ "date": ["Date invalide : utilisez le format YYYY-MM-DD."] }
```

---

## POST `/api/evenements/` – Créer un événement (US07)

**Authentification requise**, avec le rôle `ORGANISATEUR` ou `PROFESSEUR` (le professeur utilise
l'espace organisateur).

Règles :

- l'**organisateur** est toujours l'utilisateur connecté : un champ `organisateur` envoyé dans le
  corps est **ignoré** ;
- un professeur (ou un compte sans profil organisateur) reçoit automatiquement son profil
  `core.Organisateur` à sa première création, dans la même transaction que l'événement ;
- `statut` : `BROUILLON` (« Enregistrer le brouillon », par défaut) ou `EN_ATTENTE`
  (« Soumettre pour validation »). Toute autre valeur (`PUBLIE`, `COMPLET`…) est refusée :
  **seul l'administrateur publie** un événement ;
- la photo de couverture n'est pas encore gérée (tâche séparée).

### Corps de la requête

| Champ | Type | Obligatoire | Règles |
|---|---|---|---|
| `titre` | string | oui | Non vide, 150 caractères max. |
| `categories` | liste d'entiers | oui | Au moins un identifiant de `Categorie` existant. |
| `description` | string | oui | Non vide. |
| `date_debut` | date-heure ISO 8601 | oui | Dans le futur. Sans fuseau, l'heure est lue dans `Africa/Casablanca`. |
| `date_fin` | date-heure ISO 8601 | oui | Strictement après `date_debut`. |
| `lieu` | string | oui | Non vide, 150 caractères max. |
| `capacite` | entier | oui | Supérieur à 0. |
| `statut` | string | non | `BROUILLON` (défaut) ou `EN_ATTENTE`. |

Les espaces autour des textes sont retirés.

### Exemple de requête

```http
POST /api/evenements/
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "titre": "Journée de l'intelligence artificielle",
  "categories": [1, 3],
  "description": "Conférences et ateliers autour de l'IA.",
  "date_debut": "2026-12-15T09:00:00+01:00",
  "date_fin": "2026-12-15T17:00:00+01:00",
  "lieu": "Amphi A, FPK",
  "capacite": 120,
  "statut": "EN_ATTENTE"
}
```

### `201 Created`

```json
{
  "id": 7,
  "titre": "Journée de l'intelligence artificielle",
  "description": "Conférences et ateliers autour de l'IA.",
  "date_debut": "2026-12-15T09:00:00+01:00",
  "date_fin": "2026-12-15T17:00:00+01:00",
  "lieu": "Amphi A, FPK",
  "capacite": 120,
  "categories": [
    { "id": 1, "nom": "Conférence" },
    { "id": 3, "nom": "Informatique" }
  ],
  "statut": "EN_ATTENTE",
  "organisateur": {
    "id": 2,
    "first_name": "Youssef",
    "last_name": "Alami",
    "organisation": "BDE de la FPK"
  }
}
```

`organisateur.id` est l'identifiant de l'utilisateur ; `organisation` est vide pour un professeur.

### `400 Bad Request`

Erreurs regroupées par champ :

```json
{
  "titre": ["Ce champ est obligatoire."],
  "categories": ["Choisissez au moins une catégorie."],
  "description": ["Ce champ est obligatoire."],
  "date_debut": ["Ce champ est obligatoire."],
  "date_fin": ["Ce champ est obligatoire."],
  "lieu": ["Ce champ est obligatoire."],
  "capacite": ["Ce champ est obligatoire."]
}
```

Autres messages :

| Cas | Réponse |
|---|---|
| Texte vide | `{"lieu": ["Ce champ ne peut pas être vide."]}` |
| Texte trop long | `{"titre": ["Ce champ ne doit pas dépasser 150 caractères."]}` |
| Liste de catégories vide | `{"categories": ["Choisissez au moins une catégorie."]}` |
| Catégorie inconnue | `{"categories": ["Catégorie introuvable : 999."]}` |
| Date de début passée | `{"date_debut": ["La date de début doit être dans le futur."]}` |
| Fin avant (ou égale à) la date de début | `{"date_fin": ["La date de fin doit être après la date de début."]}` |
| Date mal formée | `{"date_debut": ["Date invalide : utilisez le format ISO 8601, par exemple 2026-12-15T14:00:00+01:00."]}` |
| Capacité nulle ou négative | `{"capacite": ["La capacité doit être supérieure à 0."]}` |
| Statut non autorisé | `{"statut": ["Statut invalide : choisissez BROUILLON ou EN_ATTENTE. Seul l'administrateur publie un événement."]}` |

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Rôle `ETUDIANT` ou `ADMIN` :

```json
{ "detail": "Seuls les organisateurs et les professeurs peuvent créer un événement." }
```

---

## GET `/api/evenements/<id>/` – Détail d'un événement (US08 / US14)

| Statut | Visible par |
|---|---|
| `PUBLIE`, `COMPLET`, `EN_COURS`, `TERMINE` | Tout le monde, sans authentification |
| `BROUILLON`, `EN_ATTENTE`, `ANNULE` | Son **organisateur** et les **administrateurs** (`ADMIN`) |

Pour les autres utilisateurs, connectés ou non, un événement réservé à son organisateur répond
`404` : son existence n'est pas révélée.

### `200 OK`

Même corps que la réponse `201` de `POST /api/evenements/`, plus :

- `places_restantes` (US09) : capacité moins les inscriptions `CONFIRMEE` (les inscriptions en
  liste d'attente ou annulées ne comptent pas), jamais négatif ; `null` si l'événement n'a pas de
  capacité ;
- `motif_refus` (US14, string, `""` par défaut) : lorsqu'un événement a été refusé par
  l'administrateur, il repasse au statut `BROUILLON` avec `motif_refus` renseigné (visible par
  l'organisateur et l'administrateur). Dès que l'organisateur soumet à nouveau l'événement via
  `PATCH /api/evenements/<id>/` (`"statut": "EN_ATTENTE"`), `motif_refus` est automatiquement
  effacé (`""`).

```json
{
  "id": 7,
  "titre": "…",
  "capacite": 40,
  "statut": "PUBLIE",
  "motif_refus": "",
  "places_restantes": 18
}
```

### `404 Not Found`

Identifiant inexistant, ou événement `BROUILLON`, `EN_ATTENTE` ou `ANNULE` d'un autre
organisateur :

```json
{ "detail": "Événement introuvable." }
```

---

## PATCH `/api/evenements/<id>/` – Modifier un événement (US08)

**Authentification requise.** Seul l'**organisateur de l'événement** (rôle `ORGANISATEUR` ou
`PROFESSEUR`) peut le modifier. `PUT` n'est pas proposé (`405`).

Modification partielle : seuls les champs envoyés changent. Champs acceptés : `titre`,
`categories`, `description`, `date_debut`, `date_fin`, `lieu`, `capacite`, `statut`.

Règles :

- **mêmes validations qu'à la création** (voir `POST /api/evenements/`), appliquées aux champs
  envoyés ; les dates sont comparées aux valeurs déjà enregistrées (envoyer seulement `date_fin`
  la compare à la `date_debut` existante) ;
- `categories` **remplace** la liste des catégories ;
- statut de l'événement :

  | Statut actuel | Modification |
  |---|---|
  | `BROUILLON`, `EN_ATTENTE` | Acceptée |
  | `PUBLIE`, `COMPLET` | Acceptée ; l'événement **repasse toujours `EN_ATTENTE`** (l'administration doit le revalider), même si la requête envoie `"statut": "BROUILLON"` |
  | `EN_COURS`, `TERMINE`, `ANNULE` | Refusée (`400`) |

- `statut` dans la requête : `BROUILLON` ou `EN_ATTENTE` seulement ;
- si l'événement était en `BROUILLON` après un refus (`motif_refus` renseigné) et que l'organisateur
  passe `"statut": "EN_ATTENTE"`, `motif_refus` est automatiquement effacé (`""`) ;
- `capacite` ne peut pas descendre sous le nombre d'inscriptions **confirmées** (les inscriptions
  en liste d'attente ou annulées ne comptent pas) ;
- l'organisateur ne change jamais : un champ `organisateur` envoyé est **ignoré**.

### Exemple de requête

```http
PATCH /api/evenements/7/
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "lieu": "Salle 3, FPK",
  "capacite": 80
}
```

### `200 OK`

L'événement complet, même corps que la réponse `201` de `POST /api/evenements/`. Pour un
événement qui était publié ou complet, `statut` vaut alors `EN_ATTENTE`.

### `400 Bad Request`

Mêmes messages par champ qu'à la création, plus :

| Cas | Réponse |
|---|---|
| Capacité sous les inscriptions confirmées | `{"capacite": ["La capacité ne peut pas être inférieure au nombre d'inscriptions confirmées (3)."]}` |
| Événement terminé | `{"detail": "Cet événement est terminé : il ne peut plus être modifié."}` |
| Événement annulé | `{"detail": "Cet événement est annulé : il ne peut plus être modifié."}` |
| Événement en cours | `{"detail": "Cet événement est en cours : il ne peut plus être modifié."}` |

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Utilisateur connecté qui n'est pas l'organisateur de l'événement (autre organisateur, étudiant,
administrateur) :

```json
{ "detail": "Seul l'organisateur de cet événement peut le modifier." }
```

### `404 Not Found`

```json
{ "detail": "Événement introuvable." }
```

---

## GET `/api/evenements/en-attente/` – Liste des événements à valider (US14)

**Authentification requise**, rôle `ADMIN` uniquement. Retourne les événements au statut
`EN_ATTENTE`, triés par `date_debut` croissante (puis `id`).

### Exemple de requête

```http
GET /api/evenements/en-attente/
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### `200 OK`

```json
[
  {
    "id": 7,
    "titre": "Journée de l'intelligence artificielle",
    "description": "Conférences et ateliers autour de l'IA.",
    "date_debut": "2026-12-15T09:00:00+01:00",
    "date_fin": "2026-12-15T17:00:00+01:00",
    "lieu": "Amphi A, FPK",
    "capacite": 120,
    "categories": [
      { "id": 1, "nom": "Conférence" }
    ],
    "statut": "EN_ATTENTE",
    "organisateur": {
      "id": 2,
      "first_name": "Youssef",
      "last_name": "Alami",
      "organisation": "BDE de la FPK"
    }
  }
]
```

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Utilisateur connecté qui n'est pas administrateur (`ETUDIANT`, `ORGANISATEUR`, `PROFESSEUR`) :

```json
{ "detail": "Seuls les administrateurs peuvent gérer les catégories." }
```

---

## POST `/api/evenements/<id>/validation/` – Valider ou refuser un événement (US14)

**Authentification requise**, rôle `ADMIN` uniquement. L'événement doit être au statut `EN_ATTENTE`.

La décision est exécutée dans une transaction avec un verrou `SELECT … FOR UPDATE` sur
l'événement :

- `decision = "valider"` : l'événement passe au statut `PUBLIE` et `motif_refus` est effacé (`""`) ;
- `decision = "refuser"` : l'événement repasse au statut `BROUILLON` et `motif_refus` est enregistré.
  L'organisateur peut consulter `motif_refus` dans `GET /api/evenements/<id>/`, corriger
  l'événement via `PATCH /api/evenements/<id>/` et le resoumettre (`"statut": "EN_ATTENTE"`), ce qui
  efface `motif_refus`.

### Corps de la requête

| Champ | Type | Obligatoire | Règles |
|---|---|---|---|
| `decision` | string | oui | `"valider"` ou `"refuser"`. |
| `motif_refus` | string | si `decision` = `"refuser"` | Raison du refus, non vide (les espaces seuls sont refusés). Ignoré si `decision` = `"valider"`. |

### Exemple de requête (validation)

```http
POST /api/evenements/7/validation/
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "decision": "valider"
}
```

### Exemple de requête (refus)

```http
POST /api/evenements/7/validation/
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "decision": "refuser",
  "motif_refus": "Lieu non disponible à cette date, merci de choisir la salle B2."
}
```

### `200 OK`

Retourne l'événement mis à jour (avec `statut` à `"PUBLIE"` ou `"BROUILLON"`, et `motif_refus`).

```json
{
  "id": 7,
  "titre": "Journée de l'intelligence artificielle",
  "description": "Conférences et ateliers autour de l'IA.",
  "date_debut": "2026-12-15T09:00:00+01:00",
  "date_fin": "2026-12-15T17:00:00+01:00",
  "lieu": "Amphi A, FPK",
  "capacite": 120,
  "categories": [
    { "id": 1, "nom": "Conférence" }
  ],
  "statut": "BROUILLON",
  "motif_refus": "Lieu non disponible à cette date, merci de choisir la salle B2.",
  "organisateur": {
    "id": 2,
    "first_name": "Youssef",
    "last_name": "Alami",
    "organisation": "BDE de la FPK"
  }
}
```

### `400 Bad Request`

| Cas | Réponse |
|---|---|
| Événement hors `EN_ATTENTE` | `{"detail": "Seuls les événements en attente de validation peuvent être validés ou refusés."}` |
| Décision manquante ou invalide | `{"decision": ["Décision invalide : choisissez valider ou refuser."]}` |
| Refus sans motif (ou motif vide) | `{"motif_refus": ["Un motif de refus est obligatoire pour refuser un événement."]}` |

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Utilisateur connecté qui n'est pas administrateur :

```json
{ "detail": "Seuls les administrateurs peuvent gérer les catégories." }
```

### `404 Not Found`

```json
{ "detail": "Événement introuvable." }
```

---

## GET `/api/evenements/<id>/participants/` – Liste des participants et nombre d'inscrits (US11)

**Authentification requise**, réservé à l'**organisateur propriétaire** de l'événement (rôle
`ORGANISATEUR` ou `PROFESSEUR`).

Par défaut, retourne les inscriptions actives (`CONFIRMEE` et `LISTE_ATTENTE`), triées par ordre
d'inscription (`date_inscription` croissante, puis `id`).

### Paramètres de requête

| Paramètre | Type | Défaut | Description |
|---|---|---|---|
| `statut` | string | - | Filtre optionnel : `CONFIRMEE`, `LISTE_ATTENTE` ou `ANNULEE` (`400` sinon). |

### Exemple de requête

```http
GET /api/evenements/7/participants/
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### `200 OK`

```json
{
  "evenement": {
    "id": 7,
    "titre": "Atelier Django",
    "statut": "PUBLIE",
    "capacite": 5
  },
  "nb_inscrits_confirmes": 1,
  "nb_liste_attente": 1,
  "places_restantes": 4,
  "participants": [
    {
      "id": 12,
      "statut": "CONFIRMEE",
      "date_inscription": "2026-12-01T10:00:00+01:00",
      "etudiant": {
        "id": 3,
        "first_name": "Amina",
        "last_name": "Benali",
        "email": "amina.benali@fpk.ac.ma"
      }
    }
  ]
}
```

### `400 Bad Request`

Paramètre `statut` invalide :

```json
{ "statut": ["Statut invalide : choisissez CONFIRMEE, LISTE_ATTENTE ou ANNULEE."] }
```

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Utilisateur connecté qui n'est pas l'organisateur propriétaire de l'événement (autre organisateur,
étudiant, administrateur) :

```json
{ "detail": "Seul l'organisateur de cet événement peut consulter la liste des participants." }
```

### `404 Not Found`

```json
{ "detail": "Événement introuvable." }
```

---

## POST `/api/evenements/<id>/inscription/` – S'inscrire à un événement (US09)

**Authentification requise**, rôle `ETUDIANT` uniquement. Pas de corps de requête.

Règles, dans l'ordre :

1. l'événement doit exister et être visible publiquement (`PUBLIE`, `COMPLET`, `EN_COURS`,
   `TERMINE`) ; sinon `404` ;
2. les inscriptions sont ouvertes si l'événement est `PUBLIE` ou `COMPLET` **et** que sa date de
   début est dans le futur ; sinon `400` ;
3. un étudiant déjà inscrit (`CONFIRMEE` ou `LISTE_ATTENTE`) reçoit `400` ; une inscription
   `ANNULEE` est **réactivée** (même identifiant, nouvelle date d'inscription) au lieu d'en créer
   une nouvelle ;
4. s'il reste des places, l'inscription est `CONFIRMEE` ; sinon elle part en `LISTE_ATTENTE`,
   avec sa position dans la file (ordre d'arrivée ; une inscription réactivée repart en fin de
   file) ;
5. quand la dernière place est prise, l'événement passe en `COMPLET` (et un événement `COMPLET`
   qui a encore des places repasse en `PUBLIE`).

Un événement sans capacité (`capacite` vide) a des places illimitées : l'inscription est toujours
`CONFIRMEE` et `places_restantes` vaut `null`.

**Concurrence :** la décision est prise dans une transaction, après un verrou
`SELECT … FOR UPDATE` sur l'événement. Deux étudiants qui visent la dernière place sont traités
l'un après l'autre : un seul l'obtient, l'autre part en liste d'attente.

### `201 Created`

```json
{
  "id": 31,
  "evenement": 7,
  "statut": "LISTE_ATTENTE",
  "date_inscription": "2026-11-30T10:15:00+01:00",
  "places_restantes": 0,
  "position_liste_attente": 2
}
```

`position_liste_attente` vaut `null` pour une inscription `CONFIRMEE`. `places_restantes` est
calculé après l'inscription.

### `400 Bad Request`

| Cas | Réponse |
|---|---|
| Événement en cours | `{"detail": "Les inscriptions sont fermées : cet événement est en cours."}` |
| Événement terminé | `{"detail": "Les inscriptions sont fermées : cet événement est terminé."}` |
| Date de début passée | `{"detail": "Les inscriptions sont fermées : l'événement a déjà commencé."}` |
| Déjà inscrit (confirmé ou en liste d'attente) | `{"detail": "Vous êtes déjà inscrit à cet événement."}` |

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Rôle `ORGANISATEUR`, `PROFESSEUR` ou `ADMIN` :

```json
{ "detail": "Seuls les étudiants peuvent s'inscrire à un événement." }
```

### `404 Not Found`

Identifiant inexistant, ou événement `BROUILLON`, `EN_ATTENTE` ou `ANNULE` :

```json
{ "detail": "Événement introuvable." }
```

Pour annuler une inscription : `DELETE` sur la même URL (US10, ci-dessous).

---

## DELETE `/api/evenements/<id>/inscription/` – Annuler son inscription (US10)

**Authentification requise**, rôle `ETUDIANT` uniquement. Pas de corps de requête. Même URL que
l'inscription : `POST` crée (ou réactive) l'inscription, `DELETE` l'annule.

L'inscription n'est **pas supprimée** : elle passe en `ANNULEE` et reste visible dans
`GET /api/inscriptions/mes/`. Une nouvelle inscription (`POST`) la réactive.

Règles, dans l'ordre :

1. l'étudiant doit avoir une inscription active (`CONFIRMEE` ou `LISTE_ATTENTE`) à cet
   événement ; sinon `404` ;
2. l'annulation est refusée (`400`) si l'événement est `EN_COURS`, `TERMINE` ou `ANNULE`, ou si
   sa date de début est passée ;
3. l'inscription passe en `ANNULEE` ;
4. s'il y a des places libres (une inscription `CONFIRMEE` vient d'être annulée), les premières
   inscriptions `LISTE_ATTENTE`, par ordre d'arrivée, passent automatiquement en `CONFIRMEE`, une
   par place libre ;
5. les positions dans la liste d'attente sont recalculées : elles dépendent de l'ordre d'arrivée,
   donc une annulation ou une promotion fait avancer les inscriptions suivantes ;
6. s'il reste des places après la promotion, un événement `COMPLET` repasse en `PUBLIE`.

Un événement `EN_ATTENTE` (événement publié puis modifié, en cours de revalidation, US08) accepte
l'annulation de ses inscrits.

**Concurrence :** comme pour l'inscription, tout se fait dans une transaction, après un verrou
`SELECT … FOR UPDATE` sur l'événement : une annulation et une inscription simultanées sur le même
événement sont traitées l'une après l'autre (pas de place attribuée deux fois).

### `200 OK`

```json
{
  "id": 31,
  "evenement": 7,
  "statut": "ANNULEE",
  "date_inscription": "2026-11-30T10:15:00+01:00",
  "places_restantes": 0,
  "position_liste_attente": null
}
```

`places_restantes` est calculé après l'annulation et l'éventuelle promotion : il vaut `0` si une
inscription de la liste d'attente a pris la place libérée, `null` si l'événement n'a pas de
capacité.

### `400 Bad Request`

| Cas | Réponse |
|---|---|
| Événement en cours | `{"detail": "Impossible d'annuler : cet événement est en cours."}` |
| Événement terminé | `{"detail": "Impossible d'annuler : cet événement est terminé."}` |
| Événement annulé | `{"detail": "Impossible d'annuler : cet événement a été annulé."}` |
| Date de début passée | `{"detail": "Impossible d'annuler : l'événement a déjà commencé."}` |

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Rôle `ORGANISATEUR`, `PROFESSEUR` ou `ADMIN` :

```json
{ "detail": "Seuls les étudiants peuvent s'inscrire à un événement." }
```

### `404 Not Found`

| Cas | Réponse |
|---|---|
| Identifiant inexistant, ou événement non public sans inscription de l'étudiant | `{"detail": "Événement introuvable."}` |
| Aucune inscription active (jamais inscrit, ou déjà annulée) | `{"detail": "Vous n'êtes pas inscrit à cet événement."}` |

---

## GET `/api/inscriptions/mes/` – Mes inscriptions (US09)

**Authentification requise**, rôle `ETUDIANT` uniquement (`403` sinon :
`{"detail": "Seuls les étudiants ont des inscriptions."}`).

Toutes les inscriptions de l'étudiant connecté (`CONFIRMEE`, `LISTE_ATTENTE` et `ANNULEE`), de la
plus récente à la plus ancienne. Liste vide `[]` s'il n'en a aucune.

### `200 OK`

```json
[
  {
    "id": 31,
    "statut": "LISTE_ATTENTE",
    "date_inscription": "2026-11-30T10:15:00+01:00",
    "position_liste_attente": 2,
    "evenement": {
      "id": 7,
      "titre": "Atelier IA générative",
      "date_debut": "2026-12-15T14:00:00+01:00",
      "date_fin": "2026-12-15T17:00:00+01:00",
      "lieu": "Salle 3, FPK",
      "statut": "COMPLET",
      "capacite": 40,
      "categories": [{ "id": 2, "nom": "Atelier" }],
      "places_restantes": 0
    }
  }
]
```

---

## Validation des événements par l'administrateur (US14)

**Authentification requise**, rôle `ADMIN` uniquement, pour les deux endpoints ci-dessous.

Un organisateur soumet son événement en le passant en `EN_ATTENTE` (création ou `PATCH`, US07 et
US08). L'administrateur le valide (`PUBLIE`) ou le refuse : un refus **remet l'événement en
`BROUILLON`** (il n'y a pas de statut `REFUSE`) et enregistre le motif dans `motif_refus`.

`motif_refus` est en lecture seule et n'apparaît dans les réponses des événements (dont
`GET /api/evenements/<id>/`, visible par l'organisateur et l'administrateur pour un `BROUILLON`)
que lorsqu'il n'est pas vide. Il est effacé quand l'organisateur soumet à nouveau l'événement
(passage en `EN_ATTENTE`) ou quand l'administrateur le valide.

### GET `/api/evenements/en-attente/` – Événements à valider

Liste non paginée des événements `EN_ATTENTE`, de la date de début la plus proche à la plus
lointaine. Liste vide `[]` s'il n'y en a aucun.

#### `200 OK`

```json
[
  {
    "id": 7,
    "titre": "Atelier IA générative",
    "description": "Découverte des modèles de langage.",
    "date_debut": "2026-12-15T14:00:00+01:00",
    "date_fin": "2026-12-15T17:00:00+01:00",
    "lieu": "Salle 3, FPK",
    "capacite": 40,
    "categories": [{ "id": 2, "nom": "Atelier" }],
    "statut": "EN_ATTENTE",
    "organisateur": {
      "id": 2,
      "first_name": "Youssef",
      "last_name": "Alami",
      "organisation": "BDE de la FPK"
    }
  }
]
```

### POST `/api/evenements/<id>/validation/` – Valider ou refuser un événement

L'événement doit être `EN_ATTENTE`. La décision est prise dans une transaction, après un verrou
`SELECT … FOR UPDATE` sur l'événement : deux décisions simultanées ne peuvent pas s'appliquer
toutes les deux.

#### Corps de la requête

| Champ | Type | Obligatoire | Règles |
|---|---|---|---|
| `decision` | string | oui | `valider` ou `refuser`. |
| `motif_refus` | string | si `decision` = `refuser` | Non vide, espaces autour retirés (un motif fait seulement d'espaces est refusé). Ignoré pour `valider`. |

| Décision | Effet |
|---|---|
| `valider` | `statut` → `PUBLIE`, `motif_refus` effacé |
| `refuser` | `statut` → `BROUILLON`, `motif_refus` enregistré |

#### Exemple de requête (refus)

```http
POST /api/evenements/7/validation/
Authorization: Bearer <access>
Content-Type: application/json

{
  "decision": "refuser",
  "motif_refus": "Merci de préciser la salle et le public visé."
}
```

#### `200 OK`

L'événement mis à jour, avec `motif_refus` toujours présent (chaîne vide après une validation) :

```json
{
  "id": 7,
  "titre": "Atelier IA générative",
  "description": "Découverte des modèles de langage.",
  "date_debut": "2026-12-15T14:00:00+01:00",
  "date_fin": "2026-12-15T17:00:00+01:00",
  "lieu": "Salle 3, FPK",
  "capacite": 40,
  "categories": [{ "id": 2, "nom": "Atelier" }],
  "statut": "BROUILLON",
  "organisateur": {
    "id": 2,
    "first_name": "Youssef",
    "last_name": "Alami",
    "organisation": "BDE de la FPK"
  },
  "motif_refus": "Merci de préciser la salle et le public visé."
}
```

#### `400 Bad Request`

| Cas | Réponse |
|---|---|
| Événement qui n'est pas `EN_ATTENTE` | `{"detail": "Seuls les événements en attente de validation peuvent être validés ou refusés."}` |
| `decision` absente | `{"decision": ["Ce champ est obligatoire."]}` |
| `decision` à `null` | `{"decision": ["Ce champ ne peut pas être vide."]}` |
| `decision` inconnue ou chaîne vide | `{"decision": ["Décision invalide : choisissez valider ou refuser."]}` |
| Refus sans champ `motif_refus` | `{"motif_refus": ["Le motif de refus est obligatoire."]}` |
| Refus avec `motif_refus` vide, fait seulement d'espaces ou `null` | `{"motif_refus": ["Le motif de refus ne peut pas être vide."]}` |

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Rôle `ETUDIANT`, `ORGANISATEUR` ou `PROFESSEUR` :

```json
{ "detail": "Seuls les administrateurs peuvent valider les événements." }
```

### `404 Not Found`

`POST /api/evenements/<id>/validation/` sur un identifiant inexistant :

```json
{ "detail": "Événement introuvable." }
```

---

## GET `/api/evenements/mes/` – Mes événements

**Authentification requise**, rôles `ORGANISATEUR` et `PROFESSEUR` uniquement.

Tous les événements de l'utilisateur connecté, **quel que soit leur statut** (`BROUILLON`,
`EN_ATTENTE`, `PUBLIE`, `COMPLET`, `EN_COURS`, `TERMINE`, `ANNULE`), triés par `date_debut`
croissante (puis `id`). Les événements des autres organisateurs ne sont jamais renvoyés. Liste non
paginée ; liste vide `[]` s'il n'en a aucun.

`places_restantes` se calcule comme dans le catalogue : `null` sans capacité, sinon
`max(0, capacite - inscriptions confirmées)`.

`motif_refus` (US14) n'apparaît que lorsqu'il est renseigné, comme dans
`GET /api/evenements/<id>/` : c'est le cas d'un événement refusé par l'administrateur (revenu en
`BROUILLON`). Il disparaît dès que l'organisateur soumet à nouveau l'événement (`EN_ATTENTE`).

### `200 OK`

```json
[
  {
    "id": 7,
    "titre": "Atelier IA générative",
    "statut": "PUBLIE",
    "date_debut": "2026-12-15T14:00:00+01:00",
    "date_fin": "2026-12-15T17:00:00+01:00",
    "lieu": "Salle 3, FPK",
    "categories": [{ "id": 2, "nom": "Atelier" }],
    "places_restantes": 12
  },
  {
    "id": 9,
    "titre": "Hackathon IA",
    "statut": "BROUILLON",
    "date_debut": "2027-01-20T09:00:00+01:00",
    "date_fin": "2027-01-20T18:00:00+01:00",
    "lieu": "Amphi A, FPK",
    "categories": [{ "id": 1, "nom": "Conférence" }],
    "places_restantes": 80,
    "motif_refus": "Merci de préciser la salle et le public visé."
  }
]
```

### `401 Unauthorized`

Sans jeton, ou jeton invalide ou expiré : mêmes réponses que pour `/api/auth/me/`.

### `403 Forbidden`

Rôle `ETUDIANT` ou `ADMIN` :

```json
{ "detail": "Seuls les organisateurs et les professeurs ont des événements." }
```
