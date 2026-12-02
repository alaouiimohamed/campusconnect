"""Espaces organisateur et administrateur : tableau de bord, participants,
retrait d'un inscrit, gestion des utilisateurs."""

import pytest

from core.models import Filiere, Inscription, Organisateur, Preferences
from core.tests.test_inscriptions import (
    Etat,
    Statut,
    User,
    client_pour,
    creer_evenement,
    creer_utilisateur,
    remplir,
)


def participants_url(evenement_id, inscription_id=None):
    base = f"/api/evenements/{evenement_id}/participants/"
    return f"{base}{inscription_id}/" if inscription_id else base


@pytest.fixture
def admin(db):
    return creer_utilisateur("admin@usms.ac.ma", User.Role.ADMIN)


@pytest.fixture
def autre_organisateur(db):
    user = creer_utilisateur("autre@club.ma", User.Role.ORGANISATEUR)
    return Organisateur.objects.create(user=user, organisation="Autre club")


# ---------------------------------------------------------------- organisateur


@pytest.mark.django_db
def test_tableau_de_bord_organisateur(organisateur, etudiant):
    publie = creer_evenement(organisateur, capacite=10)
    remplir(publie, 4)
    complet = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=2)
    remplir(complet, 2, prefixe="c")
    remplir(complet, 1, statut=Etat.LISTE_ATTENTE, prefixe="w")
    creer_evenement(organisateur, statut=Statut.EN_ATTENTE)
    creer_evenement(organisateur, statut=Statut.BROUILLON)

    body = (
        client_pour(organisateur.user).get("/api/organisateur/tableau-de-bord/").json()
    )

    assert body["evenements_publies"] == 2
    assert body["inscriptions"] == 6
    assert body["liste_attente"] == 1
    assert body["taux_remplissage"] == 50  # 6 places prises sur 12
    assert body["en_attente_validation"] == 1
    assert len(body["prochains"]) == 3
    assert {"confirmees", "places_restantes", "liste_attente"} <= set(
        body["prochains"][0]
    )
    assert len(body["dernieres_inscriptions"]) == 6
    assert body["dernieres_inscriptions"][0]["etudiant"] == "Amina Benali"


@pytest.mark.django_db
def test_tableau_de_bord_reserve(etudiant):
    assert client_pour().get("/api/organisateur/tableau-de-bord/").status_code == 401
    assert (
        client_pour(etudiant).get("/api/organisateur/tableau-de-bord/").status_code
        == 403
    )


@pytest.mark.django_db
def test_participants_avec_parcours_et_positions(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=1)
    Preferences.objects.create(
        user=etudiant, filiere=Filiere.objects.get(abrv="SMI"), niveau="L3"
    )
    Inscription.objects.create(user=etudiant, evenement=evenement)
    remplir(evenement, 2, statut=Etat.LISTE_ATTENTE)

    response = client_pour(organisateur.user).get(participants_url(evenement.id))

    assert response.status_code == 200
    body = response.json()
    assert body["evenement"]["confirmees"] == 1
    assert body["evenement"]["liste_attente"] == 2
    premier, *attente = body["participants"]
    assert premier["etudiant"]["parcours"] == "SMI · Licence 3"
    assert premier["etudiant"]["email"] == "amina.benali@usms.ac.ma"
    assert [p["position_liste_attente"] for p in attente] == [1, 2]


@pytest.mark.django_db
def test_participants_d_un_autre_organisateur(organisateur, autre_organisateur, admin):
    evenement = creer_evenement(organisateur)

    assert (
        client_pour(autre_organisateur.user)
        .get(participants_url(evenement.id))
        .status_code
        == 403
    )
    assert client_pour(admin).get(participants_url(evenement.id)).status_code == 200
    assert (
        client_pour(organisateur.user).get(participants_url(999999)).status_code == 404
    )


@pytest.mark.django_db
def test_retirer_un_inscrit_promeut_la_liste_d_attente(organisateur, etudiant):
    evenement = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=1)
    inscription = Inscription.objects.create(user=etudiant, evenement=evenement)
    remplir(evenement, 1, statut=Etat.LISTE_ATTENTE)

    response = client_pour(organisateur.user).delete(
        participants_url(evenement.id, inscription.id)
    )

    assert response.status_code == 200
    assert response.json()["statut"] == "ANNULEE"
    inscription.refresh_from_db()
    assert inscription.statut == Etat.ANNULEE
    assert evenement.inscriptions.filter(statut=Etat.CONFIRMEE).count() == 1
    assert evenement.inscriptions.filter(statut=Etat.LISTE_ATTENTE).count() == 0
    # Déjà retirée : introuvable.
    assert (
        client_pour(organisateur.user)
        .delete(participants_url(evenement.id, inscription.id))
        .status_code
        == 404
    )


@pytest.mark.django_db
def test_mes_evenements_compte_les_inscrits(organisateur):
    evenement = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=2)
    remplir(evenement, 2)
    remplir(evenement, 3, statut=Etat.LISTE_ATTENTE, prefixe="w")

    (element,) = client_pour(organisateur.user).get("/api/evenements/mes/").json()

    assert element["confirmees"] == 2
    assert element["liste_attente"] == 3
    assert element["capacite"] == 2


# ---------------------------------------------------------------- administrateur


@pytest.mark.django_db
def test_tableau_de_bord_admin(admin, organisateur, etudiant):
    creer_evenement(organisateur, statut=Statut.EN_ATTENTE)
    publie = creer_evenement(organisateur, capacite=4)
    remplir(publie, 1)

    response = client_pour(admin).get("/api/admin/tableau-de-bord/")

    assert response.status_code == 200
    body = response.json()
    assert body["utilisateurs"]["ADMIN"] == 1
    assert body["utilisateurs"]["ORGANISATEUR"] == 1
    assert body["evenements"]["EN_ATTENTE"] == 1
    assert body["inscriptions"] == 1
    assert body["taux_remplissage"] == 25
    assert body["a_valider"][0]["organisateur"] == "BDE de la FPK"


@pytest.mark.django_db
def test_espace_admin_reserve(organisateur, etudiant):
    for user in (organisateur.user, etudiant):
        assert client_pour(user).get("/api/admin/tableau-de-bord/").status_code == 403
        assert client_pour(user).get("/api/admin/utilisateurs/").status_code == 403


@pytest.mark.django_db
def test_utilisateurs_filtres_et_modification(admin, organisateur, etudiant):
    client = client_pour(admin)

    body = client.get("/api/admin/utilisateurs/", {"role": "etudiant"}).json()
    assert [u["email"] for u in body["results"]] == ["amina.benali@usms.ac.ma"]
    body = client.get("/api/admin/utilisateurs/", {"recherche": "bde"}).json()
    assert [u["email"] for u in body["results"]] == ["contact@bde-fpk.org"]

    response = client.patch(
        f"/api/admin/utilisateurs/{etudiant.id}/",
        {"role": "PROFESSEUR", "is_active": False, "email": "x@y.z"},
        format="json",
    )
    assert response.status_code == 200
    etudiant.refresh_from_db()
    assert etudiant.role == "PROFESSEUR"
    assert etudiant.is_active is False
    assert etudiant.email == "amina.benali@usms.ac.ma"


@pytest.mark.django_db
def test_admin_ne_modifie_pas_son_propre_compte(admin):
    response = client_pour(admin).patch(
        f"/api/admin/utilisateurs/{admin.id}/", {"role": "ETUDIANT"}, format="json"
    )

    assert response.status_code == 400
    admin.refresh_from_db()
    assert admin.role == "ADMIN"
