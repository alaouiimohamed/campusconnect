import {
  BookIcon,
  BriefcaseIcon,
  ChatIcon,
  CodeIcon,
  GraduationCapIcon,
  HandshakeIcon,
  HeartIcon,
  LeafIcon,
  LightbulbIcon,
  LockIcon,
  MicIcon,
  PaletteIcon,
  SparklesIcon,
  TrophyIcon,
} from "../components/icons";

/**
 * Icônes et textes des choix du quiz et du profil. Les listes elles-mêmes
 * viennent de GET /api/referentiel/ ; un choix inconnu reçoit une icône par
 * défaut.
 */
export const CATEGORY_DETAILS = {
  Conférence: { icon: MicIcon, hint: "Experts, tables rondes, débats" },
  Atelier: { icon: LightbulbIcon, hint: "Pratique en petits groupes" },
  Compétition: { icon: TrophyIcon, hint: "Hackathons, tournois, défis" },
  Culture: { icon: PaletteIcon, hint: "Concerts, expositions, cinéma" },
  Associatif: { icon: HandshakeIcon, hint: "Bénévolat et vie de campus" },
};

export const INTEREST_ICONS = {
  "intelligence-artificielle": SparklesIcon,
  cybersecurite: LockIcon,
  programmation: CodeIcon,
  entrepreneuriat: BriefcaseIcon,
  carriere: GraduationCapIcon,
  "arts-culture": PaletteIcon,
  sport: TrophyIcon,
  "vie-associative": HandshakeIcon,
  "sciences-recherche": BookIcon,
  environnement: LeafIcon,
  "langues-international": ChatIcon,
  "sante-bien-etre": HeartIcon,
};

/** Choix « notifications » du quiz → champs des préférences. */
export const NOTIFICATION_OPTIONS = [
  {
    value: "app",
    label: "Oui, dans l'application",
    hint: "Notifications internes sur Synapse.",
    fields: { notif_interets: true, notif_application: true, notif_email: false },
  },
  {
    value: "app_email",
    label: "Oui, dans l'application et par e-mail",
    hint: "Même chose, avec un e-mail sur votre adresse universitaire.",
    fields: { notif_interets: true, notif_application: true, notif_email: true },
  },
  {
    value: "none",
    label: "Non, pas pour le moment",
    hint: "Vous pourrez changer ce choix à tout moment dans votre profil.",
    fields: { notif_interets: false, notif_application: false, notif_email: false },
  },
];

/** Option de notification correspondant à des préférences enregistrées. */
export function notificationValue(preferences) {
  if (!preferences?.notif_interets) return preferences ? "none" : "app";
  return preferences.notif_email ? "app_email" : "app";
}
