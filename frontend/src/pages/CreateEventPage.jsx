import { useNavigate } from "react-router";
import EventForm, { EventPage } from "../components/event/EventForm";
import { toPayload } from "../components/event/eventValidation";
import { createEvenement } from "../services/evenements";

const MESSAGES = {
  forbidden:
    "Votre compte n'est pas autorisé à créer un événement : seuls les organisateurs et les professeurs le peuvent.",
};

/**
 * Création d'un événement (US07), réservée aux organisateurs et aux
 * professeurs. Deux envois possibles : brouillon (BROUILLON) ou soumission
 * pour validation par l'administrateur (EN_ATTENTE).
 * Après un 201, retour vers /organisateur avec l'état
 * { eventCreated: statut, eventId }, qui y affiche le message de succès et,
 * en attendant la page « Mes événements », un lien vers la modification.
 */
export default function CreateEventPage() {
  const navigate = useNavigate();

  async function handleSubmit({ values, statut }) {
    const created = await createEvenement({ ...toPayload(values), statut });
    navigate("/organisateur", {
      replace: true,
      state: { eventCreated: statut, eventId: created?.id },
    });
  }

  return (
    <EventPage title="Créer un événement">
      <EventForm
        onSubmit={handleSubmit}
        messages={MESSAGES}
        aside={
          <p className="event-form-page__note">
            Après l'envoi, l'administrateur valide l'événement avant sa publication
            (statut : en attente).
          </p>
        }
      />
    </EventPage>
  );
}
