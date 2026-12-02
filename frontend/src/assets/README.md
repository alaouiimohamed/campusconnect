# Images de l'interface

> **Versions provisoires.** Ces images ont été extraites de la maquette de Salma
> (capture d'écran) : leur résolution et leur détourage sont approximatifs.
> Elles sont à remplacer par les fichiers originaux de Salma, **sous le même
> nom**, sans autre modification du code.

| Fichier                    | Contenu                                           | Utilisation                                                                           |
| -------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `logo-synapse.png`         | Logo Synapse, pour fonds clairs                   | Réservé aux fonds clairs (pas encore utilisé)                                         |
| `logo-synapse-inverse.png` | Logo Synapse, version claire pour fond teal       | `AuthPanel.jsx` (hauteur minimale 56 px)                                              |
| `campus-fpk.jpg`           | Photo du campus FPK                               | `AuthPanel.jsx`, photo « Campus FPK » ; `EventForm.jsx`, image par défaut de l'aperçu |
| `hero-*.jpg` (4 photos)    | Étudiants ensemble (table, café, extérieur, code) | `HeroSlideshow.jsx`, diaporama du bandeau d'accueil (`/`)                             |
| `logo-fpk.png`             | Logo de la FPK                                    | `AuthPanel.jsx`, logos partenaires (sur fond blanc)                                   |
| `logo-usms.png`            | Logo de l'USMS                                    | `AuthPanel.jsx`, logos partenaires (sur fond blanc)                                   |

Source des photos `hero-*.jpg` : Unsplash, licence Unsplash (usage libre, y
compris commercial, sans attribution obligatoire). Ce ne sont pas des images
de la maquette : elles ne font pas partie des fichiers à remplacer.

- `hero-etudiants.jpg` : <https://images.unsplash.com/photo-1522202176988-66273c2fd55f>
- `hero-groupe.jpg` : <https://images.unsplash.com/photo-1517486808906-6ca8b3f04846>
- `hero-cafe.jpg` : <https://images.unsplash.com/photo-1543269865-cbf427effbad>
- `hero-code.jpg` : <https://images.unsplash.com/photo-1531482615713-2afd69097998>

Règles :

- chaque `<img>` porte un texte alternatif (`alt`) qui décrit l'image ;
- sur le panneau teal, utiliser uniquement `logo-synapse-inverse.png` ;
- importer les images depuis le composant
  (`import logo from "../../assets/logo-synapse-inverse.png"`) pour que Vite
  les versionne au build.
