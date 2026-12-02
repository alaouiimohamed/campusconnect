"""Billet d'une inscription confirmée (QR code, code signé)."""

import pytest

from core.billets import code_billet, verifier_code
from core.models import Etudiant, Evenement, Filiere, Inscription, Preferences
from core.tests.test_inscriptions import User, client_pour, creer_utilisateur


def url(inscription):
    return f"/api/inscriptions/{inscription.pk}/billet/"


@pytest.fixture
def evenement(organisateur):
    return Evenement.objects.create(
        titre="Hackathon campus 24 h",
        lieu="Amphi A, FPK",
        organisateur=organisateur,
        statut=Evenement.Statut.PUBLIE,
    )


@pytest.fixture
def inscription(etudiant, evenement):
    return Inscription.objects.create(user=etudiant, evenement=evenement)


def test_billet_d_une_inscription_confirmee(etudiant, inscription):
    filiere = Filiere.objects.first()
    Etudiant.objects.create(user=etudiant, code_apogee="20231234", filiere=filiere)
    Preferences.objects.create(user=etudiant, niveau="L3")

    reponse = client_pour(etudiant).get(url(inscription))

    assert reponse.status_code == 200
    billet = reponse.data
    assert billet["numero"] == f"SYN-{inscription.pk:06d}"
    assert billet["participant"] == {
        "prenom": "Amina",
        "nom": "Benali",
        "email": "amina.benali@usms.ac.ma",
        "code_apogee": "20231234",
        "filiere": filiere.nom,
        "niveau": "Licence 3",
    }
    assert billet["evenement"]["titre"] == "Hackathon campus 24 h"
    assert "Participant : Amina Benali" in billet["qr_contenu"]
    assert f"Code : {billet['code']}" in billet["qr_contenu"]
    assert verifier_code(billet["code"]) == inscription


def test_code_signe_infalsifiable(inscription):
    code = code_billet(inscription)
    autre_id = str(inscription.pk + 1)
    assert verifier_code(autre_id + code[len(str(inscription.pk)) :]) is None
    assert verifier_code("n'importe quoi") is None


def test_pas_de_billet_hors_confirmation(etudiant, inscription):
    inscription.statut = Inscription.Statut.LISTE_ATTENTE
    inscription.save()
    reponse = client_pour(etudiant).get(url(inscription))
    assert reponse.status_code == 409
    assert verifier_code(code_billet(inscription)) is None


def test_billet_d_un_autre_etudiant_introuvable(inscription):
    autre = creer_utilisateur("karim@usms.ac.ma")
    reponse = client_pour(autre).get(url(inscription))
    assert reponse.status_code == 404
    assert reponse.data["detail"] == "Inscription introuvable."


def test_billet_reserve_aux_etudiants(inscription):
    assert client_pour().get(url(inscription)).status_code == 401
    organisateur = creer_utilisateur("orga@fpk.org", User.Role.ORGANISATEUR)
    assert client_pour(organisateur).get(url(inscription)).status_code == 403
