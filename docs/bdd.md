# Schéma de Base de Données – CampusConnect (MVP 1)

## Diagramme Entité-Relation

```mermaid
erDiagram
    User ||--o| Organisateur : "a un profil"
    Organisateur ||--o{ Evenement : "organise"
    Categorie }o--o{ Evenement : "classe"
    User ||--o{ Inscription : "s inscrit"
    Evenement ||--o{ Inscription : "recoit"
    Inscription ||--o| Paiement : "regle"

    User ||--o{ Communaute : "cree / modere"
    User }o--o{ Communaute : "rejoint"
    Communaute ||--o{ Publication : "contient"
    User ||--o{ Publication : "publie"
    Evenement ||--o{ Publication : "est lie a"
    Publication ||--o{ Commentaire : "recoit"
    Commentaire ||--o{ Commentaire : "repond a"
    User ||--o{ Commentaire : "redige"
    User ||--o{ Vote : "vote"
    Publication ||--o{ Vote : "est evaluee"

    User {
        int id PK
        string email UK
        string first_name
        string last_name
        string role
        boolean is_active
    }

    Organisateur {
        int id PK
        int user_id FK
        string organisation
    }

    Categorie {
        int id PK
        string nom UK
        string description
        string abrv
    }

    Evenement {
        int id PK
        int organisateur_id FK
        string titre
        text description
        datetime date_debut
        datetime date_fin
        string lieu
        int capacite
        decimal prix
        string statut
        text motif_refus
    }

    Inscription {
        int id PK
        int evenement_id FK
        int user_id FK
        string statut
        datetime date_inscription
    }

    Paiement {
        int id PK
        int inscription_id FK
        string stripe_session_id
        string idempotency_key
        string statut
        datetime created_at
    }

    Communaute {
        int id PK
        string slug UK
        string nom
        text description
        int createur_id FK
    }

    Publication {
        int id PK
        int communaute_id FK
        int auteur_id FK
        int evenement_id FK
        string titre
        text contenu
        datetime created_at
    }

    Commentaire {
        int id PK
        int publication_id FK
        int auteur_id FK
        int parent_id FK
        text contenu
        boolean is_deleted
        datetime created_at
    }

    Vote {
        int id PK
        int publication_id FK
        int user_id FK
        int valeur
    }
```

## Règles et contraintes clés
* **Utilisateurs et rôles (`accounts`) :** `User` utilise l'email en minuscules comme identifiant de connexion, avec les rôles `ETUDIANT`, `ORGANISATEUR`, `PROFESSEUR` et `ADMIN`. L'espace organisateur vérifie strictement les rôles autorisés.
* **Événements (`core`) :** statuts `BROUILLON`, `EN_ATTENTE`, `PUBLIE`, `COMPLET`, `EN_COURS`, `TERMINE` et `ANNULE`. Toute modification sur un événement `PUBLIE` ou `COMPLET` le repasse en `EN_ATTENTE`.
* **Inscriptions et concurrence (`core`) :** statuts `CONFIRMEE`, `LISTE_ATTENTE` et `ANNULEE`. Les opérations d'inscription et d'annulation s'exécutent dans une transaction avec verrouillage pessimiste (`SELECT ... FOR UPDATE`) sur l'événement.
* **Paiements Stripe et billets :**
  * Pour les événements payants, le paiement passe par Stripe Checkout avec une clé d'idempotence combinant l'identifiant du paiement et sa date de création (`created_at`) afin d'éviter toute collision entre environnements.
  * Le billet (`GET /api/inscriptions/<id>/billet/`) n'est généré que pour le propriétaire d'une inscription `CONFIRMEE` (sinon `409 Conflict`). Son code de vérification est signé via `django.core.signing` et contrôlé par `verifier_code()`.
* **Espace Communauté (`communaute`) :**
  * Le créateur d'une communauté en devient automatiquement modérateur ; les étudiants peuvent rejoindre ou quitter une communauté.
  * Les commentaires supportent un fil imbriqué (`parent_id`) avec suppression douce (`is_deleted`) pour préserver l'affichage des réponses.
  * Les votes sont limités à `+1` ou `-1` par utilisateur et par publication.
  * Les auteurs sont exposés publiquement sous le format `Prénom N.`, jamais par leur adresse email.
* **Fuseau horaire :** stockage en UTC (`USE_TZ = True`) avec affichage et filtrage calés sur `Africa/Casablanca`.

## Migrations et données de test (`seed`)
* **Migrations :** `python manage.py migrate` applique l'activation de `pgvector` (`core.0001`), les catégories par défaut (`core.0004` : Conférence, Atelier, Compétition, Culture, Associatif) et les 6 communautés initiales (`communaute.0002`).
* **Données de démonstration :**
  * `python manage.py seed --force` (hors base de test) avec `SEED_ADMIN_PASSWORD` défini dans l'environnement.
  * `python manage.py seed_communaute` et `python manage.py seed_demo` (option `--reset` pour réinitialiser les données de démo).