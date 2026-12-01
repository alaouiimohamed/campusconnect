from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import Categorie, Evenement, Organisateur

pytestmark = pytest.mark.django_db

MESSAGE_403_VALIDATION = "Seuls les administrateurs peuvent valider les événements."


def _creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE, motif_refus=""):
    categorie, _ = Categorie.objects.get_or_create(nom="Conférence")
    debut = timezone.now() + timedelta(days=7)
    evenement = Evenement.objects.create(
        titre="Conférence IA & Cloud",
        description="Présentation des architectures modernes.",
        date_debut=debut,
        date_fin=debut + timedelta(hours=3),
        lieu="Amphithéâtre A",
        capacite=100,
        statut=statut,
        motif_refus=motif_refus,
        organisateur=organisateur,
    )
    evenement.categories.add(categorie)
    return evenement


@pytest.fixture
def client_api():
    return APIClient()


@pytest.fixture
def admin_user():
    return User.objects.create_user(
        email="admin@fpk.ac.ma",
        password="Password123!",
        first_name="Admin",
        last_name="FPK",
        role=User.Role.ADMIN,
    )


@pytest.fixture
def organisateur():
    user = User.objects.create_user(
        email="orga@fpk.ac.ma",
        password="Password123!",
        first_name="Salma",
        last_name="Idrissi",
        role=User.Role.ORGANISATEUR,
    )
    return Organisateur.objects.create(user=user, organisation="Club Tech")


@pytest.fixture
def etudiant_user():
    return User.objects.create_user(
        email="etudiant@fpk.ac.ma",
        password="Password123!",
        first_name="Youssef",
        last_name="Bennani",
        role=User.Role.ETUDIANT,
    )


def test_liste_en_attente_sans_authentification_401(client_api):
    url = reverse("evenements-en-attente")

    reponse = client_api.get(url)

    assert reponse.status_code == 401


@pytest.mark.parametrize("role_fixture", ["organisateur", "etudiant_user"])
def test_liste_en_attente_non_admin_403(client_api, request, role_fixture):
    cible = request.getfixturevalue(role_fixture)
    user = cible.user if isinstance(cible, Organisateur) else cible
    client_api.force_authenticate(user=user)
    url = reverse("evenements-en-attente")

    reponse = client_api.get(url)

    assert reponse.status_code == 403
    assert reponse.data["detail"] == MESSAGE_403_VALIDATION


def test_liste_en_attente_admin_200(client_api, admin_user, organisateur):
    evt_attente = _creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    _creer_evenement(organisateur, statut=Evenement.Statut.BROUILLON)
    _creer_evenement(organisateur, statut=Evenement.Statut.PUBLIE)

    client_api.force_authenticate(user=admin_user)
    url = reverse("evenements-en-attente")

    reponse = client_api.get(url)

    assert reponse.status_code == 200
    items = (
        reponse.data["results"]
        if isinstance(reponse.data, dict) and "results" in reponse.data
        else reponse.data
    )
    ids = [item["id"] for item in items]
    assert ids == [evt_attente.pk]


def test_validation_sans_authentification_401(client_api, organisateur):
    evenement = _creer_evenement(organisateur)
    url = reverse("evenement-validation", kwargs={"pk": evenement.pk})

    reponse = client_api.post(url, {"decision": "valider"}, format="json")

    assert reponse.status_code == 401


@pytest.mark.parametrize("role_fixture", ["organisateur", "etudiant_user"])
def test_validation_non_admin_403(client_api, request, organisateur, role_fixture):
    evenement = _creer_evenement(organisateur)
    cible = request.getfixturevalue(role_fixture)
    user = cible.user if isinstance(cible, Organisateur) else cible
    client_api.force_authenticate(user=user)
    url = reverse("evenement-validation", kwargs={"pk": evenement.pk})

    reponse = client_api.post(url, {"decision": "valider"}, format="json")

    assert reponse.status_code == 403
    assert reponse.data["detail"] == MESSAGE_403_VALIDATION


def test_validation_evenement_introuvable_404(client_api, admin_user):
    client_api.force_authenticate(user=admin_user)
    url = reverse("evenement-validation", kwargs={"pk": 999999})

    reponse = client_api.post(url, {"decision": "valider"}, format="json")

    assert reponse.status_code == 404


def test_admin_valide_evenement_en_attente(client_api, admin_user, organisateur):
    evenement = _creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    client_api.force_authenticate(user=admin_user)
    url = reverse("evenement-validation", kwargs={"pk": evenement.pk})

    reponse = client_api.post(url, {"decision": "valider"}, format="json")

    assert reponse.status_code == 200
    assert reponse.data["statut"] == Evenement.Statut.PUBLIE
    assert reponse.data.get("motif_refus", "") == ""
    evenement.refresh_from_db()
    assert evenement.statut == Evenement.Statut.PUBLIE
    assert evenement.motif_refus == ""


def test_admin_refuse_evenement_avec_motif(client_api, admin_user, organisateur):
    evenement = _creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    client_api.force_authenticate(user=admin_user)
    url = reverse("evenement-validation", kwargs={"pk": evenement.pk})
    motif = "Lieu non disponible à cette date, merci de choisir la salle B2."

    reponse = client_api.post(
        url,
        {"decision": "refuser", "motif_refus": motif},
        format="json",
    )

    assert reponse.status_code == 200
    assert reponse.data["statut"] == Evenement.Statut.BROUILLON
    assert reponse.data["motif_refus"] == motif
    evenement.refresh_from_db()
    assert evenement.statut == Evenement.Statut.BROUILLON
    assert evenement.motif_refus == motif


def test_refus_sans_motif_400(client_api, admin_user, organisateur):
    evenement = _creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    client_api.force_authenticate(user=admin_user)
    url = reverse("evenement-validation", kwargs={"pk": evenement.pk})

    reponse = client_api.post(url, {"decision": "refuser"}, format="json")

    assert reponse.status_code == 400
    assert "motif_refus" in reponse.data
    evenement.refresh_from_db()
    assert evenement.statut == Evenement.Statut.EN_ATTENTE


@pytest.mark.parametrize(
    "statut_initial",
    [
        Evenement.Statut.BROUILLON,
        Evenement.Statut.PUBLIE,
        Evenement.Statut.ANNULE,
    ],
)
def test_validation_hors_en_attente_400(
    client_api, admin_user, organisateur, statut_initial
):
    evenement = _creer_evenement(organisateur, statut=statut_initial)
    client_api.force_authenticate(user=admin_user)
    url = reverse("evenement-validation", kwargs={"pk": evenement.pk})

    reponse = client_api.post(url, {"decision": "valider"}, format="json")

    assert reponse.status_code == 400


def test_admin_peut_consulter_evenement_en_attente(
    client_api, admin_user, etudiant_user, organisateur
):
    evenement = _creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    url = reverse("evenement-detail", kwargs={"pk": evenement.pk})

    # Étudiant ou visiteur : 404
    client_api.force_authenticate(user=etudiant_user)
    assert client_api.get(url).status_code == 404

    # Admin : 200
    client_api.force_authenticate(user=admin_user)
    reponse = client_api.get(url)
    assert reponse.status_code == 200
    assert reponse.data["id"] == evenement.pk


def test_resoumission_apres_refus_efface_motif(client_api, organisateur):
    evenement = _creer_evenement(
        organisateur,
        statut=Evenement.Statut.BROUILLON,
        motif_refus="Capacité trop élevée pour cette salle.",
    )
    client_api.force_authenticate(user=organisateur.user)
    url = reverse("evenement-detail", kwargs={"pk": evenement.pk})

    reponse = client_api.patch(
        url,
        {"capacite": 50, "statut": Evenement.Statut.EN_ATTENTE},
        format="json",
    )

    assert reponse.status_code == 200
    assert reponse.data["statut"] == Evenement.Statut.EN_ATTENTE
    assert reponse.data.get("motif_refus", "") == ""
    evenement.refresh_from_db()
    assert evenement.motif_refus == ""


def test_organisateur_voit_motif_refus_dans_detail(
    client_api, admin_user, organisateur
):
    evenement = _creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    motif = "Merci de préciser la salle et le public visé."
    client_api.force_authenticate(user=admin_user)
    url_validation = reverse("evenement-validation", kwargs={"pk": evenement.pk})
    reponse = client_api.post(
        url_validation,
        {"decision": "refuser", "motif_refus": motif},
        format="json",
    )
    assert reponse.status_code == 200

    client_api.force_authenticate(user=organisateur.user)
    reponse = client_api.get(reverse("evenement-detail", kwargs={"pk": evenement.pk}))

    assert reponse.status_code == 200
    assert reponse.data["statut"] == Evenement.Statut.BROUILLON
    assert reponse.data["motif_refus"] == motif
