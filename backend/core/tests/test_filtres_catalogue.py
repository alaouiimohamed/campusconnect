from datetime import datetime, timedelta

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import Categorie, Evenement, Organisateur

pytestmark = pytest.mark.django_db


@pytest.fixture
def client_api():
    return APIClient()


@pytest.fixture
def organisateur():
    user = User.objects.create_user(
        email="orga.us06@fpk.ac.ma",
        password="Password123!",
        first_name="Salma",
        last_name="Idrissi",
        role=User.Role.ORGANISATEUR,
    )
    return Organisateur.objects.create(user=user, organisation="Club Tech")


def _creer_evenement(
    organisateur,
    titre,
    description,
    lieu,
    date_debut,
    categorie,
    statut=Evenement.Statut.PUBLIE,
):
    evt = Evenement.objects.create(
        titre=titre,
        description=description,
        date_debut=date_debut,
        date_fin=date_debut + timedelta(hours=2),
        lieu=lieu,
        capacite=50,
        statut=statut,
        organisateur=organisateur,
    )
    evt.categories.add(categorie)
    return evt


def test_recherche_mot_cle_titre_et_description(client_api, organisateur):
    cat, _ = Categorie.objects.get_or_create(nom="Conférence")
    d = timezone.now() + timedelta(days=5)
    evt1 = _creer_evenement(
        organisateur, "Atelier Python", "Introduction au web.", "Salle A1", d, cat
    )
    evt2 = _creer_evenement(
        organisateur,
        "Journée Cloud",
        "Déploiement avec Docker et Kubernetes.",
        "Amphi B",
        d,
        cat,
    )
    _creer_evenement(
        organisateur, "Tournoi Échecs", "Compétition amicale.", "Hall", d, cat
    )

    url = reverse("evenements")
    r_titre = client_api.get(f"{url}?recherche=python")
    assert r_titre.status_code == 200
    assert [e["id"] for e in r_titre.data["results"]] == [evt1.pk]

    r_desc = client_api.get(f"{url}?q=kubernetes")
    assert r_desc.status_code == 200
    assert [e["id"] for e in r_desc.data["results"]] == [evt2.pk]


def test_filtre_lieu_et_date_combinables(client_api, organisateur):
    cat_tech, _ = Categorie.objects.get_or_create(nom="Atelier")
    cat_art, _ = Categorie.objects.get_or_create(nom="Culture")
    tz = timezone.get_current_timezone()

    d1 = timezone.make_aware(datetime(2027, 3, 10, 10, 0), tz)
    d2 = timezone.make_aware(datetime(2027, 3, 20, 14, 0), tz)

    evt_match = _creer_evenement(
        organisateur, "Hackathon IA", "IA générative.", "Amphi A", d1, cat_tech
    )
    _creer_evenement(
        organisateur, "Expo Photo", "Photographie.", "Amphi A", d1, cat_art
    )
    _creer_evenement(
        organisateur, "Atelier Linux", "Administration.", "Salle C2", d2, cat_tech
    )

    url = reverse("evenements")

    # Filtre lieu seul
    r_lieu = client_api.get(f"{url}?lieu=amphi")
    assert r_lieu.status_code == 200
    assert len(r_lieu.data["results"]) == 2

    # Filtre date exacte
    r_date = client_api.get(f"{url}?date=2027-03-10")
    assert r_date.status_code == 200
    assert len(r_date.data["results"]) == 2

    # Combinaison categorie + lieu + date + recherche
    r_combo = client_api.get(
        f"{url}?categorie={cat_tech.pk}&lieu=Amphi&date=2027-03-10&recherche=générative"
    )
    assert r_combo.status_code == 200
    assert [e["id"] for e in r_combo.data["results"]] == [evt_match.pk]

    # Plage date_debut / date_fin
    r_range = client_api.get(f"{url}?date_debut=2027-03-15&date_fin=2027-03-25")
    assert r_range.status_code == 200
    assert len(r_range.data["results"]) == 1


def test_filtre_date_invalide_400(client_api):
    url = reverse("evenements")
    assert client_api.get(f"{url}?date=pas-une-date").status_code == 400
    assert client_api.get(f"{url}?date_debut=2027-99-99").status_code == 400
    assert client_api.get(f"{url}?date_fin=10-03-2027").status_code == 400
