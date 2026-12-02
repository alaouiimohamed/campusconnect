"""Billet d'un étudiant inscrit à un événement.

GET /api/inscriptions/<id>/billet/ : billet d'une inscription CONFIRMEE de
l'étudiant connecté (404 pour l'inscription d'un autre, 409 si elle n'est pas
confirmée). Le billet porte :
- un numéro lisible (SYN-000042) ;
- un code de vérification signé (django.core.signing) : il ne peut pas être
  fabriqué ni modifié sans la SECRET_KEY, et `verifier_code()` retrouve
  l'inscription correspondante (contrôle à l'entrée de l'événement) ;
- les informations du participant et de l'événement ;
- `qr_contenu` : le texte encodé dans le QR code, lisible par n'importe quel
  lecteur de QR code.
"""

from django.core import signing
from django.utils import timezone
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Inscription, Preferences
from .permissions import EstEtudiant

SALT = "campusconnect.billet"
INSCRIPTION_INTROUVABLE = "Inscription introuvable."
NIVEAUX = dict(Preferences.Niveau.choices)


class EstEtudiantBillet(EstEtudiant):
    message = "Seuls les étudiants ont des billets."


def numero_billet(inscription):
    return f"SYN-{inscription.pk:06d}"


def code_billet(inscription):
    """Code signé : « <id inscription>:<signature> »."""
    return signing.Signer(salt=SALT).sign(str(inscription.pk))


def verifier_code(code):
    """Inscription confirmée correspondant à un code signé, ou None."""
    try:
        pk = signing.Signer(salt=SALT).unsign(code)
    except signing.BadSignature:
        return None
    return (
        Inscription.objects.select_related("user", "evenement")
        .filter(pk=pk, statut=Inscription.Statut.CONFIRMEE)
        .first()
    )


def _participant(user):
    profil = getattr(user, "profil_etudiant", None)
    preferences = (
        Preferences.objects.filter(user=user).select_related("filiere").first()
    )
    filiere = (profil.filiere if profil else None) or (
        preferences.filiere if preferences else None
    )
    return {
        "prenom": user.first_name,
        "nom": user.last_name,
        "email": user.email,
        "code_apogee": profil.code_apogee if profil else "",
        "filiere": filiere.nom if filiere else "",
        "niveau": NIVEAUX.get(preferences.niveau, "") if preferences else "",
    }


def _date(valeur):
    if valeur is None:
        return "à définir"
    return timezone.localtime(valeur).strftime("%d/%m/%Y %H:%M")


def qr_contenu(inscription, participant):
    """Texte du QR code : lisible tel quel par un lecteur de QR code."""
    evenement = inscription.evenement
    lignes = [
        "SYNAPSE · BILLET",
        f"N° {numero_billet(inscription)}",
        f"Participant : {participant['prenom']} {participant['nom']}",
    ]
    if participant["filiere"]:
        lignes.append(f"Filière : {participant['filiere']}")
    lignes += [
        f"Événement : {evenement.titre}",
        f"Date : {_date(evenement.date_debut)}",
        f"Lieu : {evenement.lieu}",
        f"Code : {code_billet(inscription)}",
    ]
    return "\n".join(lignes)


class BilletView(APIView):
    permission_classes = [IsAuthenticated, EstEtudiantBillet]

    def get(self, request, pk):
        inscription = (
            Inscription.objects.select_related("evenement", "user")
            .filter(pk=pk, user=request.user)
            .first()
        )
        if inscription is None:
            raise NotFound(INSCRIPTION_INTROUVABLE)
        if inscription.statut != Inscription.Statut.CONFIRMEE:
            return Response(
                {
                    "detail": "Le billet n'est disponible que pour une inscription "
                    "confirmée."
                },
                status=409,
            )

        evenement = inscription.evenement
        participant = _participant(request.user)
        return Response(
            {
                "numero": numero_billet(inscription),
                "code": code_billet(inscription),
                "date_inscription": inscription.date_inscription,
                "participant": participant,
                "evenement": {
                    "id": evenement.id,
                    "titre": evenement.titre,
                    "date_debut": evenement.date_debut,
                    "date_fin": evenement.date_fin,
                    "lieu": evenement.lieu,
                    "statut": evenement.statut,
                },
                "qr_contenu": qr_contenu(inscription, participant),
            }
        )
