"""Tests de l'API de consultation et de modification d'un événement (US08)."""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import Categorie, Evenement, Inscription, Organisateur

User = get_user_model()
Statut = Evenement.Statut

INTROUVABLE = {"detail": "Événement introuvable."}
PAS_PROPRIETAIRE = {"detail": "Seul l'organisateur de cet événement peut le modifier."}


def creer_utilisateur(email, role):
    return User.objects.create_user(
        email=email,
        password="Campus-Connect-2026!",
        first_name="Youssef",
        last_name="Alami",
        role=role,
    )


def client_pour(user=None):
    client = APIClient()
    if user is not None:
        client.force_authenticate(user)
    return client


def url(evenement_id):
    return f"/api/evenements/{evenement_id}/"


@pytest.fixture
def organisateur(db):
    user = creer_utilisateur("contact@bde-fpk.org", User.Role.ORGANISATEUR)
    Organisateur.objects.create(user=user, organisation="BDE de la FPK")
    return user


@pytest.fixture
def autre_organisateur(db):
    user = creer_utilisateur("club-ia@exemple.com", User.Role.ORGANISATEUR)
    Organisateur.objects.create(user=user, organisation="Club IA")
    return user


@pytest.fixture
def categories(db):
    return [
        Categorie.objects.get_or_create(nom="Conférence")[0],
        Categorie.objects.get_or_create(nom="Atelier")[0],
    ]


def creer_evenement(user, categories, statut=Statut.BROUILLON, **champs):
    debut = timezone.now() + timedelta(days=10)
    valeurs = {
        "titre": "Journée de l'intelligence artificielle",
        "description": "Conférences et ateliers autour de l'IA.",
        "date_debut": debut,
        "date_fin": debut + timedelta(hours=3),
        "lieu": "Amphi A, FPK",
        "capacite": 120,
        **champs,
    }
    organisateur, _ = Organisateur.objects.get_or_create(user=user)
    evenement = Evenement.objects.create(
        organisateur=organisateur, statut=statut, **valeurs
    )
    evenement.categories.set(categories[:1])
    return evenement


@pytest.fixture
def brouillon(organisateur, categories):
    return creer_evenement(organisateur, categories)


def modifier(user, evenement, data):
    return client_pour(user).patch(url(evenement.id), data, format="json")


def inscrire(evenement, nombre, statut=Inscription.Statut.CONFIRMEE, prefixe="e"):
    for i in range(nombre):
        etudiant = creer_utilisateur(f"{prefixe}{i}@usms.ac.ma", User.Role.ETUDIANT)
        Inscription.objects.create(user=etudiant, evenement=evenement, statut=statut)


def test_url():
    assert reverse("evenement-detail", args=[7]) == "/api/evenements/7/"


# ---------------------------------------------------------------- GET


@pytest.mark.django_db
def test_get_brouillon_par_son_organisateur(organisateur, brouillon, categories):
    response = client_pour(organisateur).get(url(brouillon.id))

    assert response.status_code == 200
    assert response.json() == {
        "id": brouillon.id,
        "titre": "Journée de l'intelligence artificielle",
        "description": "Conférences et ateliers autour de l'IA.",
        "date_debut": response.json()["date_debut"],
        "date_fin": response.json()["date_fin"],
        "lieu": "Amphi A, FPK",
        "capacite": 120,
        "prix": None,
        "is_paid": False,
        "categories": [{"id": categories[0].id, "nom": "Conférence"}],
        "statut": "BROUILLON",
        "organisateur": {
            "id": organisateur.id,
            "first_name": "Youssef",
            "last_name": "Alami",
            "organisation": "BDE de la FPK",
        },
        "image_url": "",
        "image_credit": "",
        "niveau": "",
        "prerequis": "",
        "programme": [],
        "centres_interet": [],
        "filieres": [],
        "places_restantes": 120,
    }


@pytest.mark.django_db
@pytest.mark.parametrize("statut", [Statut.BROUILLON, Statut.EN_ATTENTE, Statut.ANNULE])
def test_get_non_public_invisible_pour_les_autres(
    autre_organisateur, organisateur, categories, statut
):
    evenement = creer_evenement(organisateur, categories, statut=statut)

    for client in (client_pour(autre_organisateur), client_pour()):
        response = client.get(url(evenement.id))
        assert response.status_code == 404
        assert response.json() == INTROUVABLE


@pytest.mark.django_db
@pytest.mark.parametrize("statut", [Statut.BROUILLON, Statut.EN_ATTENTE, Statut.ANNULE])
def test_get_non_public_visible_par_son_organisateur(organisateur, categories, statut):
    evenement = creer_evenement(organisateur, categories, statut=statut)

    response = client_pour(organisateur).get(url(evenement.id))

    assert response.status_code == 200
    assert response.json()["statut"] == statut


@pytest.mark.django_db
@pytest.mark.parametrize(
    "statut", [Statut.PUBLIE, Statut.COMPLET, Statut.EN_COURS, Statut.TERMINE]
)
def test_get_public_visible_par_tous(
    organisateur, autre_organisateur, categories, statut
):
    evenement = creer_evenement(organisateur, categories, statut=statut)

    for client in (client_pour(), client_pour(autre_organisateur)):
        response = client.get(url(evenement.id))
        assert response.status_code == 200
        assert response.json()["statut"] == statut


@pytest.mark.django_db
def test_get_inexistant_404():
    response = client_pour().get(url(999999))

    assert response.status_code == 404
    assert response.json() == INTROUVABLE


# ---------------------------------------------------------------- PATCH : droits


@pytest.mark.django_db
def test_patch_par_le_proprietaire(organisateur, brouillon, categories):
    response = modifier(
        organisateur,
        brouillon,
        {"titre": "  Atelier IA générative  ", "categories": [categories[1].id]},
    )

    assert response.status_code == 200
    assert response.json()["titre"] == "Atelier IA générative"
    assert response.json()["categories"] == [{"id": categories[1].id, "nom": "Atelier"}]
    brouillon.refresh_from_db()
    assert brouillon.titre == "Atelier IA générative"
    assert list(brouillon.categories.all()) == [categories[1]]
    # Champs non envoyés inchangés.
    assert brouillon.lieu == "Amphi A, FPK"
    assert brouillon.statut == Statut.BROUILLON


@pytest.mark.django_db
def test_patch_par_un_professeur_proprietaire(categories):
    professeur = creer_utilisateur("k.idrissi@usms.ac.ma", User.Role.PROFESSEUR)
    evenement = creer_evenement(professeur, categories)

    response = modifier(professeur, evenement, {"lieu": "Salle 3, FPK"})

    assert response.status_code == 200
    assert response.json()["lieu"] == "Salle 3, FPK"


@pytest.mark.django_db
def test_patch_par_un_autre_organisateur_403(autre_organisateur, brouillon):
    response = modifier(autre_organisateur, brouillon, {"titre": "Piraté"})

    assert response.status_code == 403
    assert response.json() == PAS_PROPRIETAIRE
    brouillon.refresh_from_db()
    assert brouillon.titre == "Journée de l'intelligence artificielle"


@pytest.mark.django_db
@pytest.mark.parametrize("role", [User.Role.ETUDIANT, User.Role.ADMIN])
def test_patch_par_un_etudiant_ou_un_admin_403(brouillon, role):
    user = creer_utilisateur("autre@usms.ac.ma", role)

    response = modifier(user, brouillon, {"titre": "Piraté"})

    assert response.status_code == 403
    assert response.json() == PAS_PROPRIETAIRE


@pytest.mark.django_db
def test_patch_sans_jeton_401(brouillon):
    response = modifier(None, brouillon, {"titre": "Piraté"})

    assert response.status_code == 401


@pytest.mark.django_db
def test_patch_inexistant_404(organisateur):
    response = client_pour(organisateur).patch(
        url(999999), {"titre": "X"}, format="json"
    )

    assert response.status_code == 404
    assert response.json() == INTROUVABLE


@pytest.mark.django_db
def test_put_non_propose_405(organisateur, brouillon):
    response = client_pour(organisateur).put(
        url(brouillon.id), {"titre": "X"}, format="json"
    )

    assert response.status_code == 405


@pytest.mark.django_db
def test_organisateur_du_corps_ignore(organisateur, autre_organisateur, brouillon):
    response = modifier(
        organisateur, brouillon, {"organisateur": autre_organisateur.id, "titre": "X"}
    )

    assert response.status_code == 200
    assert response.json()["organisateur"]["id"] == organisateur.id
    brouillon.refresh_from_db()
    assert brouillon.organisateur_id == organisateur.id


# ---------------------------------------------------------------- PATCH : statuts


@pytest.mark.django_db
@pytest.mark.parametrize("statut", [Statut.PUBLIE, Statut.COMPLET])
def test_publie_ou_complet_modifie_repasse_en_attente(organisateur, categories, statut):
    evenement = creer_evenement(organisateur, categories, statut=statut)

    response = modifier(organisateur, evenement, {"lieu": "Salle 3, FPK"})

    assert response.status_code == 200
    assert response.json()["statut"] == "EN_ATTENTE"
    evenement.refresh_from_db()
    assert evenement.statut == Statut.EN_ATTENTE
    assert evenement.lieu == "Salle 3, FPK"


@pytest.mark.django_db
@pytest.mark.parametrize("statut", [Statut.PUBLIE, Statut.COMPLET])
def test_publie_ou_complet_repasse_en_attente_meme_si_brouillon_demande(
    organisateur, categories, statut
):
    evenement = creer_evenement(organisateur, categories, statut=statut)

    response = modifier(
        organisateur, evenement, {"titre": "Nouveau titre", "statut": "BROUILLON"}
    )

    assert response.status_code == 200
    assert response.json()["statut"] == "EN_ATTENTE"
    evenement.refresh_from_db()
    assert evenement.statut == Statut.EN_ATTENTE
    assert evenement.titre == "Nouveau titre"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "depart, demande",
    [
        (Statut.BROUILLON, "EN_ATTENTE"),
        (Statut.EN_ATTENTE, "BROUILLON"),
    ],
)
def test_changement_de_statut_autorise(organisateur, categories, depart, demande):
    evenement = creer_evenement(organisateur, categories, statut=depart)

    response = modifier(organisateur, evenement, {"statut": demande})

    assert response.status_code == 200
    evenement.refresh_from_db()
    assert evenement.statut == demande


@pytest.mark.django_db
@pytest.mark.parametrize("statut", ["PUBLIE", "COMPLET", "TERMINE", "ANNULE", "X"])
def test_statut_demande_refuse(organisateur, brouillon, statut):
    response = modifier(organisateur, brouillon, {"statut": statut})

    assert response.status_code == 400
    assert response.json() == {
        "statut": [
            "Statut invalide : choisissez BROUILLON ou EN_ATTENTE. "
            "Seul l'administrateur publie un événement."
        ]
    }
    brouillon.refresh_from_db()
    assert brouillon.statut == Statut.BROUILLON


@pytest.mark.django_db
@pytest.mark.parametrize(
    "statut, libelle",
    [
        (Statut.TERMINE, "terminé"),
        (Statut.ANNULE, "annulé"),
        (Statut.EN_COURS, "en cours"),
    ],
)
def test_evenement_non_modifiable_400(organisateur, categories, statut, libelle):
    evenement = creer_evenement(organisateur, categories, statut=statut)

    response = modifier(organisateur, evenement, {"titre": "Nouveau titre"})

    assert response.status_code == 400
    assert response.json() == {
        "detail": f"Cet événement est {libelle} : il ne peut plus être modifié."
    }
    evenement.refresh_from_db()
    assert evenement.titre == "Journée de l'intelligence artificielle"
    assert evenement.statut == statut


@pytest.mark.django_db
def test_termine_d_un_autre_organisateur_reste_403(autre_organisateur, categories):
    evenement = creer_evenement(autre_organisateur, categories, statut=Statut.TERMINE)
    intrus = creer_utilisateur("intrus@exemple.com", User.Role.ORGANISATEUR)

    response = modifier(intrus, evenement, {"titre": "X"})

    assert response.status_code == 403


# ---------------------------------------------------------------- PATCH : validations


@pytest.mark.django_db
def test_date_debut_passee(organisateur, brouillon):
    hier = (timezone.now() - timedelta(days=1)).isoformat()

    response = modifier(organisateur, brouillon, {"date_debut": hier})

    assert response.status_code == 400
    assert response.json() == {
        "date_debut": ["La date de début doit être dans le futur."]
    }


@pytest.mark.django_db
def test_date_fin_avant_le_debut_enregistre(organisateur, brouillon):
    fin = (brouillon.date_debut - timedelta(hours=1)).isoformat()

    response = modifier(organisateur, brouillon, {"date_fin": fin})

    assert response.status_code == 400
    assert response.json() == {
        "date_fin": ["La date de fin doit être après la date de début."]
    }


@pytest.mark.django_db
def test_debut_deplace_apres_la_fin_enregistree(organisateur, brouillon):
    debut = (brouillon.date_fin + timedelta(hours=1)).isoformat()

    response = modifier(organisateur, brouillon, {"date_debut": debut})

    assert response.status_code == 400
    assert response.json() == {
        "date_fin": ["La date de fin doit être après la date de début."]
    }


@pytest.mark.django_db
def test_deplacer_les_deux_dates(organisateur, brouillon):
    debut = timezone.now() + timedelta(days=30)
    response = modifier(
        organisateur,
        brouillon,
        {
            "date_debut": debut.isoformat(),
            "date_fin": (debut + timedelta(hours=2)).isoformat(),
        },
    )

    assert response.status_code == 200
    brouillon.refresh_from_db()
    assert brouillon.date_debut == debut


@pytest.mark.django_db
@pytest.mark.parametrize(
    "data, erreur",
    [
        ({"capacite": 0}, {"capacite": ["La capacité doit être supérieure à 0."]}),
        ({"titre": "  "}, {"titre": ["Ce champ ne peut pas être vide."]}),
        ({"categories": []}, {"categories": ["Choisissez au moins une catégorie."]}),
        ({"categories": [999999]}, {"categories": ["Catégorie introuvable : 999999."]}),
    ],
)
def test_memes_validations_qu_a_la_creation(organisateur, brouillon, data, erreur):
    response = modifier(organisateur, brouillon, data)

    assert response.status_code == 400
    assert response.json() == erreur


@pytest.mark.django_db
def test_capacite_sous_les_inscriptions_confirmees_refusee(organisateur, brouillon):
    inscrire(brouillon, 3)
    # Les inscriptions en liste d'attente ou annulées ne comptent pas.
    inscrire(brouillon, 1, Inscription.Statut.LISTE_ATTENTE, prefixe="attente")
    inscrire(brouillon, 1, Inscription.Statut.ANNULEE, prefixe="annulee")

    response = modifier(organisateur, brouillon, {"capacite": 2})

    assert response.status_code == 400
    assert response.json() == {
        "capacite": [
            "La capacité ne peut pas être inférieure au nombre "
            "d'inscriptions confirmées (3)."
        ]
    }
    brouillon.refresh_from_db()
    assert brouillon.capacite == 120


@pytest.mark.django_db
def test_capacite_egale_aux_inscriptions_confirmees_acceptee(organisateur, brouillon):
    inscrire(brouillon, 3)
    inscrire(brouillon, 2, Inscription.Statut.LISTE_ATTENTE, prefixe="attente")

    response = modifier(organisateur, brouillon, {"capacite": 3})

    assert response.status_code == 200
    brouillon.refresh_from_db()
    assert brouillon.capacite == 3
