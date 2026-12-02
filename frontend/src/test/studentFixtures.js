/** Données communes aux tests des pages étudiantes (quiz, accueil, profil…). */

export const YEAR = new Date().getFullYear() + 1;

export const REFERENTIEL = {
  filieres: [
    { id: 1, nom: "Mathématiques et Informatique", abrv: "SMI" },
    { id: 2, nom: "Sciences de la Matière Physique", abrv: "SMP" },
  ],
  niveaux: [
    { code: "L1", libelle: "Licence 1" },
    { code: "L3", libelle: "Licence 3" },
  ],
  categories: [
    { id: 1, nom: "Conférence" },
    { id: 2, nom: "Atelier" },
  ],
  centres_interet: [
    { id: 5, nom: "Intelligence artificielle", slug: "intelligence-artificielle" },
    { id: 6, nom: "Sport", slug: "sport" },
    { id: 7, nom: "Carrière et stages", slug: "carriere" },
  ],
};

/** Préférences enregistrées (quiz complété). */
export const PREFERENCES = {
  filiere: REFERENTIEL.filieres[0],
  niveau: "L3",
  categories: [REFERENTIEL.categories[1]],
  centres_interet: [REFERENTIEL.centres_interet[0]],
  notif_interets: true,
  notif_application: true,
  notif_email: false,
  rappel_evenements: true,
  statut_quiz: "COMPLETE",
  date_maj: new Date().toISOString(),
};

/** Préférences d'un étudiant qui n'a pas encore répondu au quiz. */
export const PREFERENCES_VIDES = {
  filiere: null,
  niveau: "",
  categories: [],
  centres_interet: [],
  notif_interets: true,
  notif_application: true,
  notif_email: false,
  rappel_evenements: true,
  statut_quiz: "A_FAIRE",
  date_maj: new Date().toISOString(),
};

export function evenement(id, titre, overrides = {}) {
  return {
    id,
    titre,
    description: "Description.",
    date_debut: `${YEAR}-12-1${id % 10}T14:00:00Z`,
    date_fin: `${YEAR}-12-1${id % 10}T17:00:00Z`,
    lieu: "Salle 3, FPK",
    capacite: 40,
    places_restantes: 18,
    statut: "PUBLIE",
    categories: [{ id: 2, nom: "Atelier" }],
    centres_interet: [],
    image_url: "",
    ...overrides,
  };
}

export function inscription(id, evt, statut = "CONFIRMEE", overrides = {}) {
  return {
    id,
    statut,
    date_inscription: "2026-11-05T10:15:00+01:00",
    position_liste_attente: statut === "LISTE_ATTENTE" ? 2 : null,
    evenement: evt,
    ...overrides,
  };
}
