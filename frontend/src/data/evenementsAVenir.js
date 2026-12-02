import campusPhoto from "../assets/campus-fpk.jpg";

/**
 * Événements affichés sur la page d'accueil publique.
 *
 * PROVISOIRE : l'API n'expose pas encore de liste publique des événements
 * publiés (GET /api/evenements/ n'existe pas, voir docs/api.md). Ces données
 * reprennent la maquette de Salma et ont la forme attendue de l'API
 * (titre, date_debut, lieu, capacite, places_restantes) ; elles seront
 * remplacées par l'appel à l'API dès qu'il existera.
 *
 * `image` : photo de l'événement, ou null (carte teal décorée).
 */
export const EVENEMENTS_A_VENIR = [
  {
    id: 1,
    titre: "Atelier IA générative",
    categorie: "Atelier",
    date_debut: "2026-12-10T14:00:00+01:00",
    lieu: "Salle 3",
    capacite: 36,
    places_restantes: 18,
    image: campusPhoto,
  },
  {
    id: 2,
    titre: "Conférence cybersécurité",
    categorie: "Conférence",
    date_debut: "2026-12-15T16:00:00+01:00",
    lieu: "Amphi A",
    capacite: 60,
    places_restantes: 42,
    image: campusPhoto,
  },
  {
    id: 3,
    titre: "Hackathon campus 24 h",
    categorie: "Compétition",
    date_debut: "2026-12-19T09:00:00+01:00",
    lieu: "Bibliothèque",
    capacite: 40,
    places_restantes: 0,
    image: campusPhoto,
  },
  {
    id: 4,
    titre: "Festival Abidat Rma",
    categorie: "Culture",
    date_debut: "2026-12-26T18:00:00+01:00",
    lieu: "Khouribga",
    capacite: 100,
    places_restantes: 75,
    image: null,
  },
  {
    id: 5,
    titre: "Atelier CV et entretien",
    categorie: "Atelier",
    date_debut: "2027-01-04T14:00:00+01:00",
    lieu: "Salle 1",
    capacite: 30,
    places_restantes: 9,
    image: campusPhoto,
  },
  {
    id: 6,
    titre: "Mine d'Art · exposition",
    categorie: "Culture",
    date_debut: "2027-01-06T10:00:00+01:00",
    lieu: "Khouribga",
    capacite: 40,
    places_restantes: 20,
    image: null,
  },
];
