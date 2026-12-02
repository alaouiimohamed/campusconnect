"""Tests de GET /api/evenements/mes/ (événements de l'organisateur connecté)."""

from datetime import timedelta

import pytest
from django.utils import timezone

from core.models import Evenement, Inscription, Organisateur
from core.tests.test_inscriptions import (
    User,
    client_pour,
    creer_evenement,
    creer_utilisateur,
    remplir,
)

pytestmark = pytest.mark.django_db

Statut = Evenement.Statut
Etat = Inscription.Statut

MES = "/api/evenements/mes/"
INTERDIT = {"detail": "Seuls les organisateurs et les professeurs ont des événements."}

# Fixtures `organisateur` et `etudiant` : voir conftest.py.


def dans(jours):
    return timezone.now() + timedelta(days=jours)


def test_sans_jeton_401():
    assert client_pour().get(MES).status_code == 401


def test_etudiant_403(etudiant):
    reponse = client_pour(etudiant).get(MES)

    assert reponse.status_code == 403
    assert reponse.json() == INTERDIT


def test_admin_403():
    admin = creer_utilisateur("admin@usms.ac.ma", User.Role.ADMIN)

    reponse = client_pour(admin).get(MES)

    assert reponse.status_code == 403
    assert reponse.json() == INTERDIT


def test_liste_vide(organisateur):
    reponse = client_pour(organisateur.user).get(MES)

    assert reponse.status_code == 200
    assert reponse.json() == []


def test_professeur_sans_evenement_liste_vide():
    professeur = creer_utilisateur("prof@usms.ac.ma", User.Role.PROFESSEUR)

    reponse = client_pour(professeur).get(MES)

    assert reponse.status_code == 200
    assert reponse.json() == []


def test_professeur_voit_ses_evenements():
    professeur = creer_utilisateur("prof@usms.ac.ma", User.Role.PROFESSEUR)
    profil = Organisateur.objects.create(user=professeur)
    evenement = creer_evenement(profil, statut=Statut.BROUILLON)

    reponse = client_pour(professeur).get(MES)

    assert reponse.status_code == 200
    assert [e["id"] for e in reponse.json()] == [evenement.id]


def test_seulement_ses_propres_evenements(organisateur):
    autre_user = creer_utilisateur("autre@club.org", User.Role.ORGANISATEUR)
    autre = Organisateur.objects.create(user=autre_user, organisation="Club")
    mien = creer_evenement(organisateur)
    creer_evenement(autre)
    creer_evenement(autre, statut=Statut.BROUILLON)

    reponse = client_pour(organisateur.user).get(MES)

    assert [e["id"] for e in reponse.json()] == [mien.id]


def test_tous_les_statuts(organisateur):
    for i, statut in enumerate(Statut.values):
        creer_evenement(organisateur, statut=statut, date_debut=dans(i + 1))

    reponse = client_pour(organisateur.user).get(MES)

    assert reponse.status_code == 200
    assert sorted(e["statut"] for e in reponse.json()) == sorted(Statut.values)


def test_tri_par_date_debut(organisateur):
    tard = creer_evenement(organisateur, date_debut=dans(30))
    tot = creer_evenement(organisateur, date_debut=dans(2))
    milieu = creer_evenement(organisateur, date_debut=dans(10))

    reponse = client_pour(organisateur.user).get(MES)

    assert [e["id"] for e in reponse.json()] == [tot.id, milieu.id, tard.id]


def test_champs_et_places_restantes(organisateur):
    evenement = creer_evenement(organisateur, capacite=10)
    remplir(evenement, 3)
    remplir(evenement, 2, statut=Etat.LISTE_ATTENTE, prefixe="a")
    remplir(evenement, 1, statut=Etat.ANNULEE, prefixe="x")

    reponse = client_pour(organisateur.user).get(MES)

    (element,) = reponse.json()
    assert set(element) == {
        "id",
        "titre",
        "statut",
        "date_debut",
        "date_fin",
        "lieu",
        "categories",
        "image_url",
        "capacite",
        "prix",
        "is_paid",
        "places_restantes",
        "confirmees",
        "liste_attente",
    }
    assert element["id"] == evenement.id
    assert element["statut"] == Statut.PUBLIE
    assert element["categories"] == [
        {"id": evenement.categories.get().id, "nom": "Atelier"}
    ]
    # Seules les inscriptions CONFIRMEE sont décomptées.
    assert element["places_restantes"] == 7


def test_motif_refus_present_seulement_si_renseigne(organisateur):
    motif = "Merci de préciser la salle et le public visé."
    refuse = creer_evenement(
        organisateur, statut=Statut.BROUILLON, date_debut=dans(2), motif_refus=motif
    )
    sans_motif = creer_evenement(
        organisateur, statut=Statut.BROUILLON, date_debut=dans(5)
    )

    reponse = client_pour(organisateur.user).get(MES)

    assert reponse.status_code == 200
    par_id = {e["id"]: e for e in reponse.json()}
    assert par_id[refuse.id]["motif_refus"] == motif
    assert "motif_refus" not in par_id[sans_motif.id]
