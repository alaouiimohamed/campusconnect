from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import Categorie, Evenement, Inscription, Organisateur

URL = "/api/evenements/"


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def organisateur():
    user = User.objects.create_user(
        email="orga.catalogue@campus.ma",
        password="Password123!",
        first_name="Karim",
        last_name="Benali",
        role=User.Role.ORGANISATEUR,
    )
    return Organisateur.objects.create(user=user, organisation="Club Info")


@pytest.fixture
def categories():
    tech = Categorie.objects.create(nom="Tech")
    sport = Categorie.objects.create(nom="Sport")
    return tech, sport


def _creer_evenement(organisateur, **kwargs):
    now = timezone.now()
    defaults = {
        "titre": "Événement test",
        "description": "Description test",
        "date_debut": now + timedelta(days=5),
        "date_fin": now + timedelta(days=5, hours=2),
        "lieu": "Amphi A",
        "capacite": 50,
        "statut": Evenement.Statut.PUBLIE,
        "organisateur": organisateur,
    }
    defaults.update(kwargs)
    return Evenement.objects.create(**defaults)


@pytest.mark.django_db
class TestEvenementCatalogue:
    def test_acces_public_sans_jeton(self, api_client, organisateur):
        _creer_evenement(organisateur, titre="Conférence IA")

        response = api_client.get(URL)

        assert response.status_code == 200
        assert response.data["count"] == 1
        assert response.data["results"][0]["titre"] == "Conférence IA"

    def test_statuts_visibles_par_defaut(self, api_client, organisateur):
        _creer_evenement(organisateur, titre="Publié", statut=Evenement.Statut.PUBLIE)
        _creer_evenement(organisateur, titre="Complet", statut=Evenement.Statut.COMPLET)
        _creer_evenement(
            organisateur, titre="En cours", statut=Evenement.Statut.EN_COURS
        )
        _creer_evenement(
            organisateur, titre="Brouillon", statut=Evenement.Statut.BROUILLON
        )
        _creer_evenement(
            organisateur, titre="En attente", statut=Evenement.Statut.EN_ATTENTE
        )
        _creer_evenement(organisateur, titre="Annulé", statut=Evenement.Statut.ANNULE)
        _creer_evenement(organisateur, titre="Terminé", statut=Evenement.Statut.TERMINE)

        response = api_client.get(URL)

        assert response.status_code == 200
        titres = {e["titre"] for e in response.data["results"]}
        assert titres == {"Publié", "Complet", "En cours"}

    def test_filtre_passes_retourne_uniquement_termine(self, api_client, organisateur):
        _creer_evenement(organisateur, titre="Publié", statut=Evenement.Statut.PUBLIE)
        _creer_evenement(organisateur, titre="Terminé", statut=Evenement.Statut.TERMINE)
        _creer_evenement(
            organisateur, titre="Brouillon", statut=Evenement.Statut.BROUILLON
        )
        _creer_evenement(organisateur, titre="Annulé", statut=Evenement.Statut.ANNULE)

        response = api_client.get(URL, {"passes": "1"})

        assert response.status_code == 200
        titres = [e["titre"] for e in response.data["results"]]
        assert titres == ["Terminé"]

    def test_tri_par_date_debut_croissante(self, api_client, organisateur):
        now = timezone.now()
        _creer_evenement(
            organisateur,
            titre="Plus tard",
            date_debut=now + timedelta(days=10),
            date_fin=now + timedelta(days=10, hours=2),
        )
        _creer_evenement(
            organisateur,
            titre="Demain",
            date_debut=now + timedelta(days=1),
            date_fin=now + timedelta(days=1, hours=2),
        )
        _creer_evenement(
            organisateur,
            titre="Dans 5 jours",
            date_debut=now + timedelta(days=5),
            date_fin=now + timedelta(days=5, hours=2),
        )

        response = api_client.get(URL)

        assert response.status_code == 200
        titres = [e["titre"] for e in response.data["results"]]
        assert titres == ["Demain", "Dans 5 jours", "Plus tard"]

    def test_calcul_places_restantes(self, api_client, organisateur):
        ev_publie = _creer_evenement(
            organisateur,
            titre="Atelier Python",
            capacite=10,
            statut=Evenement.Statut.PUBLIE,
        )
        ev_complet = _creer_evenement(
            organisateur,
            titre="Hackathon",
            capacite=2,
            statut=Evenement.Statut.COMPLET,
        )
        ev_illimite = _creer_evenement(
            organisateur,
            titre="Forum ouvert",
            capacite=None,
            statut=Evenement.Statut.PUBLIE,
        )

        u1 = User.objects.create_user(email="u1@campus.ma", password="Password123!")
        u2 = User.objects.create_user(email="u2@campus.ma", password="Password123!")
        u3 = User.objects.create_user(email="u3@campus.ma", password="Password123!")
        u4 = User.objects.create_user(email="u4@campus.ma", password="Password123!")

        Inscription.objects.create(
            user=u1, evenement=ev_publie, statut=Inscription.Statut.CONFIRMEE
        )
        Inscription.objects.create(
            user=u2, evenement=ev_publie, statut=Inscription.Statut.CONFIRMEE
        )
        Inscription.objects.create(
            user=u3, evenement=ev_publie, statut=Inscription.Statut.ANNULEE
        )
        Inscription.objects.create(
            user=u4, evenement=ev_publie, statut=Inscription.Statut.LISTE_ATTENTE
        )
        Inscription.objects.create(
            user=u1, evenement=ev_complet, statut=Inscription.Statut.CONFIRMEE
        )
        Inscription.objects.create(
            user=u2, evenement=ev_complet, statut=Inscription.Statut.CONFIRMEE
        )

        response = api_client.get(URL)

        assert response.status_code == 200
        par_id = {e["id"]: e for e in response.data["results"]}
        assert par_id[ev_publie.id]["places_restantes"] == 8
        assert par_id[ev_complet.id]["places_restantes"] == 0
        assert par_id[ev_illimite.id]["places_restantes"] is None

    def test_complet_capacite_augmentee_meme_places_liste_et_detail(
        self, api_client, organisateur
    ):
        evenement = _creer_evenement(
            organisateur,
            titre="Conférence pleine",
            capacite=2,
            statut=Evenement.Statut.COMPLET,
        )
        for i in range(2):
            etudiant = User.objects.create_user(
                email=f"complet{i}@campus.ma", password="Password123!"
            )
            Inscription.objects.create(
                user=etudiant,
                evenement=evenement,
                statut=Inscription.Statut.CONFIRMEE,
            )
        # La capacité augmente, l'événement reste COMPLET.
        Evenement.objects.filter(pk=evenement.pk).update(capacite=3)

        liste = api_client.get(URL)
        detail = api_client.get(f"{URL}{evenement.id}/")

        assert liste.status_code == 200
        assert detail.status_code == 200
        par_id = {e["id"]: e for e in liste.data["results"]}
        assert par_id[evenement.id]["places_restantes"] == 1
        assert detail.data["places_restantes"] == 1

    def test_filtre_par_categorie(self, api_client, organisateur, categories):
        tech, sport = categories
        ev_tech = _creer_evenement(organisateur, titre="Conf Django")
        ev_tech.categories.add(tech)
        ev_sport = _creer_evenement(organisateur, titre="Tournoi Foot")
        ev_sport.categories.add(sport)

        response = api_client.get(URL, {"categorie": tech.id})

        assert response.status_code == 200
        assert response.data["count"] == 1
        assert response.data["results"][0]["titre"] == "Conf Django"

    def test_filtre_categorie_invalide_retourne_liste_vide(
        self, api_client, organisateur
    ):
        _creer_evenement(organisateur, titre="Conf Django")

        response = api_client.get(URL, {"categorie": "invalide"})

        assert response.status_code == 200
        assert response.data["count"] == 0
        assert response.data["results"] == []

    def test_recherche_titre_et_lieu(self, api_client, organisateur):
        _creer_evenement(organisateur, titre="Atelier Docker", lieu="Salle B12")
        _creer_evenement(
            organisateur, titre="Soirée Cinéma", lieu="Amphithéâtre Central"
        )

        res_titre = api_client.get(URL, {"recherche": "docker"})
        assert res_titre.status_code == 200
        assert [e["titre"] for e in res_titre.data["results"]] == ["Atelier Docker"]

        res_lieu = api_client.get(URL, {"q": "amphithéâtre"})
        assert res_lieu.status_code == 200
        assert [e["titre"] for e in res_lieu.data["results"]] == ["Soirée Cinéma"]

    def test_pagination(self, api_client, organisateur):
        now = timezone.now()
        for i in range(15):
            _creer_evenement(
                organisateur,
                titre=f"Événement {i:02d}",
                date_debut=now + timedelta(days=i + 1),
                date_fin=now + timedelta(days=i + 1, hours=2),
            )

        res_p1 = api_client.get(URL)
        assert res_p1.status_code == 200
        assert res_p1.data["count"] == 15
        assert len(res_p1.data["results"]) == 12
        assert res_p1.data["next"] is not None
        assert res_p1.data["previous"] is None

        res_p2 = api_client.get(URL, {"page": 2})
        assert res_p2.status_code == 200
        assert len(res_p2.data["results"]) == 3
        assert res_p2.data["next"] is None
        assert res_p2.data["previous"] is not None

        res_custom = api_client.get(URL, {"page_size": 5})
        assert res_custom.status_code == 200
        assert len(res_custom.data["results"]) == 5

    def test_post_reste_protege(self, api_client):
        response = api_client.post(URL, {})
        assert response.status_code == 401
