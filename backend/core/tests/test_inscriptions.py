"""Tests de l'inscription à un événement et de « Mes inscriptions » (US09)."""

import threading
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.db import connections, transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.inscriptions import inscrire
from core.models import Categorie, Evenement, Inscription, Organisateur

User = get_user_model()
Statut = Evenement.Statut
Etat = Inscription.Statut

MES = "/api/inscriptions/mes/"
INTROUVABLE = {"detail": "Événement introuvable."}
DEJA_INSCRIT = {"detail": "Vous êtes déjà inscrit à cet événement."}


def url(evenement_id):
    return f"/api/evenements/{evenement_id}/inscription/"


def creer_utilisateur(email, role=User.Role.ETUDIANT):
    return User.objects.create_user(
        email=email,
        password="Campus-Connect-2026!",
        first_name="Amina",
        last_name="Benali",
        role=role,
    )


def client_pour(user=None):
    client = APIClient()
    if user is not None:
        client.force_authenticate(user)
    return client


@pytest.fixture
def organisateur(db):
    user = creer_utilisateur("contact@bde-fpk.org", User.Role.ORGANISATEUR)
    return Organisateur.objects.create(user=user, organisation="BDE de la FPK")


@pytest.fixture
def etudiant(db):
    return creer_utilisateur("amina.benali@usms.ac.ma")


def creer_evenement(organisateur, statut=Statut.PUBLIE, capacite=40, **champs):
    debut = champs.pop("date_debut", timezone.now() + timedelta(days=10))
    evenement = Evenement.objects.create(
        organisateur=organisateur,
        titre="Atelier IA générative",
        description="Initiation pratique.",
        date_debut=debut,
        date_fin=debut + timedelta(hours=3),
        lieu="Salle 3, FPK",
        capacite=capacite,
        statut=statut,
        **champs,
    )
    categorie, _ = Categorie.objects.get_or_create(nom="Atelier")
    evenement.categories.add(categorie)
    return evenement


def remplir(evenement, nombre, statut=Etat.CONFIRMEE, prefixe="e"):
    """Crée `nombre` inscriptions d'étudiants (sans passer par l'API)."""
    for i in range(nombre):
        user = creer_utilisateur(f"{prefixe}{i}@usms.ac.ma")
        Inscription.objects.create(user=user, evenement=evenement, statut=statut)


def sinscrire(user, evenement):
    return client_pour(user).post(url(evenement.id), format="json")


def test_urls():
    assert reverse("evenement-inscription", args=[7]) == url(7)
    assert reverse("mes-inscriptions") == MES


# ---------------------------------------------------------------- droits


@pytest.mark.django_db
def test_sans_jeton_401(organisateur):
    evenement = creer_evenement(organisateur)

    assert client_pour().post(url(evenement.id)).status_code == 401
    assert not Inscription.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize(
    "role", [User.Role.ORGANISATEUR, User.Role.PROFESSEUR, User.Role.ADMIN]
)
def test_autres_roles_403(organisateur, role):
    evenement = creer_evenement(organisateur)
    user = creer_utilisateur("autre@usms.ac.ma", role)

    response = sinscrire(user, evenement)

    assert response.status_code == 403
    assert response.json() == {
        "detail": "Seuls les étudiants peuvent s'inscrire à un événement."
    }
    assert not Inscription.objects.exists()


@pytest.mark.django_db
def test_evenement_inexistant_404(etudiant):
    response = client_pour(etudiant).post(url(999999))

    assert response.status_code == 404
    assert response.json() == INTROUVABLE


@pytest.mark.django_db
@pytest.mark.parametrize("statut", [Statut.BROUILLON, Statut.EN_ATTENTE, Statut.ANNULE])
def test_evenement_non_public_404(organisateur, etudiant, statut):
    evenement = creer_evenement(organisateur, statut=statut)

    response = sinscrire(etudiant, evenement)

    assert response.status_code == 404
    assert response.json() == INTROUVABLE
    assert not Inscription.objects.exists()


# ---------------------------------------------------------------- inscriptions fermées


@pytest.mark.django_db
@pytest.mark.parametrize(
    "statut, message",
    [
        (Statut.EN_COURS, "cet événement est en cours."),
        (Statut.TERMINE, "cet événement est terminé."),
    ],
)
def test_statut_ferme_400(organisateur, etudiant, statut, message):
    evenement = creer_evenement(organisateur, statut=statut)

    response = sinscrire(etudiant, evenement)

    assert response.status_code == 400
    assert response.json() == {"detail": f"Les inscriptions sont fermées : {message}"}
    assert not Inscription.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize("statut", [Statut.PUBLIE, Statut.COMPLET])
def test_evenement_deja_commence_400(organisateur, etudiant, statut):
    evenement = creer_evenement(
        organisateur,
        statut=statut,
        date_debut=timezone.now() - timedelta(minutes=5),
    )

    response = sinscrire(etudiant, evenement)

    assert response.status_code == 400
    assert response.json() == {
        "detail": "Les inscriptions sont fermées : l'événement a déjà commencé."
    }


# ---------------------------------------------------------------- places


@pytest.mark.django_db
def test_inscription_confirmee(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=40)
    remplir(evenement, 3)

    response = sinscrire(etudiant, evenement)

    assert response.status_code == 201
    inscription = Inscription.objects.get(user=etudiant, evenement=evenement)
    assert response.json() == {
        "id": inscription.id,
        "evenement": evenement.id,
        "statut": "CONFIRMEE",
        "date_inscription": response.json()["date_inscription"],
        "places_restantes": 36,
        "position_liste_attente": None,
    }
    assert inscription.statut == Etat.CONFIRMEE
    evenement.refresh_from_db()
    assert evenement.statut == Statut.PUBLIE


@pytest.mark.django_db
def test_derniere_place_passe_l_evenement_en_complet(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=3)
    remplir(evenement, 2)

    response = sinscrire(etudiant, evenement)

    assert response.status_code == 201
    assert response.json()["statut"] == "CONFIRMEE"
    assert response.json()["places_restantes"] == 0
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET


@pytest.mark.django_db
def test_evenement_complet_liste_d_attente_avec_position(organisateur):
    evenement = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=2)
    remplir(evenement, 2)
    premier = creer_utilisateur("premier@usms.ac.ma")
    second = creer_utilisateur("second@usms.ac.ma")

    reponse_1 = sinscrire(premier, evenement)
    reponse_2 = sinscrire(second, evenement)

    assert reponse_1.status_code == 201
    assert reponse_1.json()["statut"] == "LISTE_ATTENTE"
    assert reponse_1.json()["places_restantes"] == 0
    assert reponse_1.json()["position_liste_attente"] == 1
    assert reponse_2.json()["position_liste_attente"] == 2
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET


@pytest.mark.django_db
def test_publie_mais_plein_liste_d_attente_et_complet(organisateur, etudiant):
    # Cas incohérent (statut PUBLIE alors que toutes les places sont prises) :
    # l'inscription part en liste d'attente et l'événement passe en COMPLET.
    evenement = creer_evenement(organisateur, statut=Statut.PUBLIE, capacite=1)
    remplir(evenement, 1)

    response = sinscrire(etudiant, evenement)

    assert response.json()["statut"] == "LISTE_ATTENTE"
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET


@pytest.mark.django_db
def test_seules_les_confirmees_occupent_une_place(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=2)
    remplir(evenement, 1)
    remplir(evenement, 2, Etat.ANNULEE, prefixe="annulee")
    remplir(evenement, 1, Etat.LISTE_ATTENTE, prefixe="attente")

    response = sinscrire(etudiant, evenement)

    assert response.json()["statut"] == "CONFIRMEE"
    assert response.json()["places_restantes"] == 0


@pytest.mark.django_db
def test_sans_capacite_places_illimitees(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=None)
    remplir(evenement, 5)

    response = sinscrire(etudiant, evenement)

    assert response.json()["statut"] == "CONFIRMEE"
    assert response.json()["places_restantes"] is None
    evenement.refresh_from_db()
    assert evenement.statut == Statut.PUBLIE


# ---------------------------------------------------------------- déjà inscrit


@pytest.mark.django_db
@pytest.mark.parametrize("etat", [Etat.CONFIRMEE, Etat.LISTE_ATTENTE])
def test_deja_inscrit_400(organisateur, etudiant, etat):
    evenement = creer_evenement(organisateur)
    Inscription.objects.create(user=etudiant, evenement=evenement, statut=etat)

    response = sinscrire(etudiant, evenement)

    assert response.status_code == 400
    assert response.json() == DEJA_INSCRIT
    assert Inscription.objects.filter(user=etudiant).count() == 1


@pytest.mark.django_db
def test_double_requete_une_seule_inscription(organisateur, etudiant):
    evenement = creer_evenement(organisateur)

    assert sinscrire(etudiant, evenement).status_code == 201
    assert sinscrire(etudiant, evenement).json() == DEJA_INSCRIT
    assert Inscription.objects.filter(user=etudiant).count() == 1


@pytest.mark.django_db
def test_inscription_annulee_reactivee(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=10)
    ancienne = Inscription.objects.create(
        user=etudiant, evenement=evenement, statut=Etat.ANNULEE
    )
    Inscription.objects.filter(pk=ancienne.pk).update(
        date_inscription=timezone.now() - timedelta(days=3)
    )

    response = sinscrire(etudiant, evenement)

    assert response.status_code == 201
    assert response.json()["id"] == ancienne.id
    assert response.json()["statut"] == "CONFIRMEE"
    ancienne.refresh_from_db()
    assert ancienne.statut == Etat.CONFIRMEE
    assert ancienne.date_inscription > timezone.now() - timedelta(minutes=1)
    assert Inscription.objects.filter(user=etudiant).count() == 1


@pytest.mark.django_db
def test_annulee_reactivee_en_fin_de_liste_d_attente(organisateur, etudiant):
    evenement = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=1)
    remplir(evenement, 1)
    # Annulée il y a longtemps : la réactivation ne doit pas doubler la file.
    ancienne = Inscription.objects.create(
        user=etudiant, evenement=evenement, statut=Etat.ANNULEE
    )
    Inscription.objects.filter(pk=ancienne.pk).update(
        date_inscription=timezone.now() - timedelta(days=3)
    )
    remplir(evenement, 2, Etat.LISTE_ATTENTE, prefixe="attente")

    response = sinscrire(etudiant, evenement)

    assert response.json()["statut"] == "LISTE_ATTENTE"
    assert response.json()["position_liste_attente"] == 3


# ------------------------------------------- GET /api/evenements/<id>/


@pytest.mark.django_db
def test_detail_evenement_places_restantes(organisateur):
    evenement = creer_evenement(organisateur, capacite=10)
    remplir(evenement, 4)
    remplir(evenement, 3, Etat.LISTE_ATTENTE, prefixe="attente")
    remplir(evenement, 2, Etat.ANNULEE, prefixe="annulee")

    response = client_pour().get(f"/api/evenements/{evenement.id}/")

    assert response.status_code == 200
    assert response.json()["places_restantes"] == 6


@pytest.mark.django_db
def test_detail_evenement_sans_capacite(organisateur):
    evenement = creer_evenement(organisateur, capacite=None)

    response = client_pour().get(f"/api/evenements/{evenement.id}/")

    assert response.json()["places_restantes"] is None


# ------------------------------------------- GET /api/inscriptions/mes/


@pytest.mark.django_db
def test_mes_inscriptions_sans_jeton_401():
    assert client_pour().get(MES).status_code == 401


@pytest.mark.django_db
@pytest.mark.parametrize(
    "role", [User.Role.ORGANISATEUR, User.Role.PROFESSEUR, User.Role.ADMIN]
)
def test_mes_inscriptions_autres_roles_403(role):
    user = creer_utilisateur("autre@usms.ac.ma", role)

    response = client_pour(user).get(MES)

    assert response.status_code == 403
    assert response.json() == {"detail": "Seuls les étudiants ont des inscriptions."}


@pytest.mark.django_db
def test_mes_inscriptions_vide(etudiant):
    response = client_pour(etudiant).get(MES)

    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.django_db
def test_mes_inscriptions(organisateur, etudiant):
    ouvert = creer_evenement(organisateur, capacite=10)
    remplir(ouvert, 2)
    complet = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=1)
    remplir(complet, 1, prefixe="plein")
    remplir(complet, 1, Etat.LISTE_ATTENTE, prefixe="avant")
    termine = creer_evenement(organisateur, statut=Statut.TERMINE)
    autre = creer_utilisateur("autre@usms.ac.ma")
    Inscription.objects.create(user=autre, evenement=termine)

    sinscrire(etudiant, ouvert)
    sinscrire(etudiant, complet)
    Inscription.objects.create(user=etudiant, evenement=termine, statut=Etat.ANNULEE)

    response = client_pour(etudiant).get(MES)

    assert response.status_code == 200
    data = response.json()
    # Uniquement ses inscriptions, de la plus récente à la plus ancienne.
    assert [item["evenement"]["id"] for item in data] == [
        termine.id,
        complet.id,
        ouvert.id,
    ]
    assert [item["statut"] for item in data] == [
        "ANNULEE",
        "LISTE_ATTENTE",
        "CONFIRMEE",
    ]
    assert [item["position_liste_attente"] for item in data] == [None, 2, None]

    confirmee = data[2]
    assert set(confirmee) == {
        "id",
        "statut",
        "date_inscription",
        "position_liste_attente",
        "evenement",
    }
    assert confirmee["evenement"] == {
        "id": ouvert.id,
        "titre": "Atelier IA générative",
        "date_debut": confirmee["evenement"]["date_debut"],
        "date_fin": confirmee["evenement"]["date_fin"],
        "lieu": "Salle 3, FPK",
        "statut": "PUBLIE",
        "capacite": 10,
        "categories": [{"id": ouvert.categories.get().id, "nom": "Atelier"}],
        "places_restantes": 7,
    }
    assert data[1]["evenement"]["places_restantes"] == 0


# ---------------------------------------------------------------- concurrence


def _en_thread(cible):
    """Lance `cible` dans un thread avec sa propre connexion à la base."""

    def executer():
        try:
            cible()
        finally:
            connections.close_all()

    thread = threading.Thread(target=executer, daemon=True)
    thread.start()
    return thread


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_derniere_place_verrou_pendant_une_autre_inscription(organisateur):
    """Pendant qu'une transaction tient le verrou et prend la dernière place,
    une autre inscription attend : elle voit ensuite l'événement plein et part
    en liste d'attente (sans verrou, elle aurait compté une place libre)."""
    evenement = creer_evenement(organisateur, capacite=2)
    remplir(evenement, 1)
    premier = creer_utilisateur("premier@usms.ac.ma")
    second = creer_utilisateur("second@usms.ac.ma")
    verrou_pris = threading.Event()
    liberer = threading.Event()
    resultat = {}

    def premiere_transaction():
        with transaction.atomic():
            Evenement.objects.select_for_update().get(pk=evenement.pk)
            verrou_pris.set()
            liberer.wait(timeout=30)
            Inscription.objects.create(user=premier, evenement=evenement)

    def seconde_inscription():
        try:
            resultat["statut"] = inscrire(second, evenement.pk).inscription.statut
        except Exception as erreur:
            resultat["erreur"] = erreur

    t1 = _en_thread(premiere_transaction)
    assert verrou_pris.wait(timeout=30)
    t2 = _en_thread(seconde_inscription)
    t2.join(timeout=2)
    assert t2.is_alive(), "la seconde inscription aurait dû attendre le verrou"

    liberer.set()
    t1.join(timeout=30)
    t2.join(timeout=30)

    assert "erreur" not in resultat, resultat.get("erreur")
    assert resultat["statut"] == Etat.LISTE_ATTENTE
    assert evenement.inscriptions.filter(statut=Etat.CONFIRMEE).count() == 2
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_deux_etudiants_simultanes_sur_la_derniere_place(organisateur):
    evenement = creer_evenement(organisateur, capacite=1)
    etudiants = [creer_utilisateur(f"rapide{i}@usms.ac.ma") for i in range(2)]
    depart = threading.Barrier(2)
    statuts, erreurs = [], []

    def tenter(user):
        def cible():
            depart.wait(timeout=30)
            try:
                statuts.append(inscrire(user, evenement.pk).inscription.statut)
            except Exception as erreur:
                erreurs.append(erreur)

        return cible

    threads = [_en_thread(tenter(user)) for user in etudiants]
    for thread in threads:
        thread.join(timeout=30)

    assert erreurs == []
    assert sorted(statuts) == [Etat.CONFIRMEE, Etat.LISTE_ATTENTE]
    assert evenement.inscriptions.filter(statut=Etat.CONFIRMEE).count() == 1
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET
