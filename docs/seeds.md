# Comment générer les données de test en local

Pour peupler votre base de données locale après la fusion de la branche dans `develop`, suivez simplement ces 4 étapes depuis le dossier `backend/` :

1. **Mettre à jour la branche locale :**

   ```bash
   git switch develop
   git pull origin develop
   ```

2. **Activer l'environnement virtuel :**

   ```bash
   # Windows (PowerShell)
   .\.venv\Scripts\Activate.ps1

   # Linux / macOS
   source .venv/bin/activate
   ```

3. **Appliquer les migrations :**

   ```bash
   python manage.py migrate
   ```

4. **Lancer la commande de seed :**

   ```bash
   python manage.py seed
   ```

**Bon à savoir :** La commande est *idempotente*. Vous pouvez la relancer plusieurs fois sans risque de créer de doublons.

## Comptes de test disponibles

Tous les comptes générés partagent le mot de passe de test : `TestPassword123!`

| Rôle | Adresse email |
| :--- | :--- |
| Administrateur | `admin@campusconnect.ma` |
| Professeur | `professeur@campusconnect.ma` |
| Organisateur | `organisateur@campusconnect.ma` |
| Étudiant | `etudiant@campusconnect.ma` |

*Identifiants de connexion des comptes de test locaux.*