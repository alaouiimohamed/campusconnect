from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import Categorie, Evenement, Inscription, Organisateur

pytestmark = pytest.mark.django_db


def _creer_evenement(organisateur, capacite=10):
    categorie, _ = Categorie.objects.get_or_create(nom="Conférence")
    debut = timezone.now() + timedelta(days=7)
    evenement = Evenement.objects.create(
        titre="Atelier Django",
        description="Atelier pratique.",
        date_debut=debut,
        date_fin=debut + timedelta(hours=2),
        lieu="Salle B1",
        capacite=capacite,
        statut=Evenement.Statut.PUBLIE,
        organisateur=organisateur,
    )
    evenement.categories.add(categorie)
    return evenement


@pytest.fixture
def client_api():
    return APIClient()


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
def autre_organisateur():
    user = User.objects.create_user(
        email="autre.orga@fpk.ac.ma",
        password="Password123!",
        first_name="Karim",
        last_name="Tazi",
        role=User.Role.ORGANISATEUR,
    )
    return Organisateur.objects.create(user=user, organisation="Club IA")


@pytest.fixture
def etudiant_user():
    return User.objects.create_user(
        email="etudiant1@fpk.ac.ma",
        password="Password123!",
        first_name="Amina",
        last_name="Benali",
        role=User.Role.ETUDIANT,
    )


@pytest.fixture
def admin_user():
    return User.objects.create_user(
        email="admin@fpk.ac.ma",
        password="Password123!",
        first_name="Admin",
        last_name="FPK",
        role=User.Role.ADMIN,
    )


def test_participants_sans_authentification_401(client_api, organisateur):
    evenement = _creer_evenement(organisateur)
    url = reverse("evenement-participants", kwargs={"pk": evenement.pk})

    reponse = client_api.get(url)

    assert reponse.status_code == 401


def test_participants_evenement_introuvable_404(client_api, organisateur):
    client_api.force_authenticate(user=organisateur.user)
    url = reverse("evenement-participants", kwargs={"pk": 999999})

    reponse = client_api.get(url)

    assert reponse.status_code == 404


@pytest.mark.parametrize(
    "role_fixture", ["autre_organisateur", "etudiant_user", "admin_user"]
)
def test_participants_non_proprietaire_403(
    client_api, request, organisateur, role_fixture
):
    evenement = _creer_evenement(organisateur)
    cible = request.getfixturevalue(role_fixture)
    user = cible.user if isinstance(cible, Organisateur) else cible
    client_api.force_authenticate(user=user)
    url = reverse("evenement-participants", kwargs={"pk": evenement.pk})

    reponse = client_api.get(url)

    assert reponse.status_code == 403


def test_participants_proprietaire_compteurs_et_liste(
    client_api, organisateur, etudiant_user
):
    evenement = _creer_evenement(organisateur, capacite=5)
    etudiant_2 = User.objects.create_user(
        email="etudiant2@fpk.ac.ma",
        password="Password123!",
        first_name="Youssef",
        last_name="Alami",
        role=User.Role.ETUDIANT,
    )
    etudiant_3 = User.objects.create_user(
        email="etudiant3@fpk.ac.ma",
        password="Password123!",
        first_name="Nadia",
        last_name="Fassi",
        role=User.Role.ETUDIANT,
    )

    Inscription.objects.create(
        user=etudiant_user,
        evenement=evenement,
        statut=Inscription.Statut.CONFIRMEE,
    )
    Inscription.objects.create(
        user=etudiant_2,
        evenement=evenement,
        statut=Inscription.Statut.LISTE_ATTENTE,
    )
    Inscription.objects.create(
        user=etudiant_3,
        evenement=evenement,
        statut=Inscription.Statut.ANNULEE,
    )

    client_api.force_authenticate(user=organisateur.user)
    url = reverse("evenement-participants", kwargs={"pk": evenement.pk})

    reponse = client_api.get(url)

    assert reponse.status_code == 200
    assert reponse.data["nb_inscrits_confirmes"] == 1
    assert reponse.data["nb_liste_attente"] == 1
    assert reponse.data["places_restantes"] == 4
    emails = [p["etudiant"]["email"] for p in reponse.data["participants"]]
    assert emails == ["etudiant1@fpk.ac.ma", "etudiant2@fpk.ac.ma"]


def test_participants_filtre_statut(client_api, organisateur, etudiant_user):
    evenement = _creer_evenement(organisateur, capacite=5)
    etudiant_2 = User.objects.create_user(
        email="etudiant2@fpk.ac.ma",
        password="Password123!",
        first_name="Youssef",
        last_name="Alami",
        role=User.Role.ETUDIANT,
    )
    Inscription.objects.create(
        user=etudiant_user,
        evenement=evenement,
        statut=Inscription.Statut.CONFIRMEE,
    )
    Inscription.objects.create(
        user=etudiant_2,
        evenement=evenement,
        statut=Inscription.Statut.ANNULEE,
    )

    client_api.force_authenticate(user=organisateur.user)
    url = reverse("evenement-participants", kwargs={"pk": evenement.pk})

    reponse_annules = client_api.get(f"{url}?statut=ANNULEE")
    assert reponse_annules.status_code == 200
    assert len(reponse_annules.data["participants"]) == 1
    assert (
        reponse_annules.data["participants"][0]["etudiant"]["email"]
        == "etudiant2@fpk.ac.ma"
    )

    reponse_invalide = client_api.get(f"{url}?statut=INCONNU")
    assert reponse_invalide.status_code == 400


def test_participants_evenement_vide(client_api, organisateur):
    evenement = _creer_evenement(organisateur, capacite=None)
    client_api.force_authenticate(user=organisateur.user)
    url = reverse("evenement-participants", kwargs={"pk": evenement.pk})

    reponse = client_api.get(url)

    assert reponse.status_code == 200
    assert reponse.data["nb_inscrits_confirmes"] == 0
    assert reponse.data["nb_liste_attente"] == 0
    assert reponse.data["places_restantes"] is None
    assert reponse.data["participants"] == []
