"""Tests de l'annulation d'une inscription (US10) :
DELETE /api/evenements/<id>/inscription/."""

from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from core.inscriptions import position_liste_attente
from core.models import Evenement, Inscription
from core.tests.test_inscriptions import (
    INTROUVABLE,
    User,
    client_pour,
    creer_evenement,
    creer_utilisateur,
    sinscrire,
    url,
)

Statut = Evenement.Statut
Etat = Inscription.Statut

NON_INSCRIT = {"detail": "Vous n'êtes pas inscrit à cet événement."}


def annuler(user, evenement):
    return client_pour(user).delete(url(evenement.id))


def inscrire_en_base(evenement, email, statut=Etat.CONFIRMEE):
    """Inscription créée directement en base ; l'ordre de création donne
    l'ordre d'arrivée dans la liste d'attente."""
    user = creer_utilisateur(email)
    return Inscription.objects.create(user=user, evenement=evenement, statut=statut)


def test_meme_url_que_l_inscription():
    assert reverse("evenement-inscription", args=[7]) == url(7)


@pytest.mark.django_db
def test_sans_jeton_401(organisateur):
    evenement = creer_evenement(organisateur)

    reponse = client_pour().delete(url(evenement.id))

    assert reponse.status_code == 401


@pytest.mark.django_db
@pytest.mark.parametrize(
    "role", [User.Role.ORGANISATEUR, User.Role.PROFESSEUR, User.Role.ADMIN]
)
def test_autres_roles_403(organisateur, role):
    evenement = creer_evenement(organisateur)
    user = creer_utilisateur("autre@usms.ac.ma", role)

    reponse = annuler(user, evenement)

    assert reponse.status_code == 403


@pytest.mark.django_db
def test_evenement_inexistant_404(etudiant):
    reponse = client_pour(etudiant).delete(url(999999))

    assert reponse.status_code == 404
    assert reponse.json() == INTROUVABLE


@pytest.mark.django_db
def test_non_inscrit_404(organisateur, etudiant):
    evenement = creer_evenement(organisateur)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 404
    assert reponse.json() == NON_INSCRIT


@pytest.mark.django_db
def test_inscription_deja_annulee_404(organisateur, etudiant):
    evenement = creer_evenement(organisateur)
    Inscription.objects.create(user=etudiant, evenement=evenement, statut=Etat.ANNULEE)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 404
    assert reponse.json() == NON_INSCRIT


@pytest.mark.django_db
def test_evenement_non_public_sans_inscription_reste_introuvable(
    organisateur, etudiant
):
    evenement = creer_evenement(organisateur, statut=Statut.BROUILLON)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 404
    assert reponse.json() == INTROUVABLE


@pytest.mark.django_db
def test_annulation_simple(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=10)
    inscription = Inscription.objects.create(user=etudiant, evenement=evenement)
    inscrire_en_base(evenement, "autre@usms.ac.ma")

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 200
    data = reponse.json()
    assert data["id"] == inscription.id
    assert data["evenement"] == evenement.id
    assert data["statut"] == Etat.ANNULEE
    assert data["places_restantes"] == 9
    assert data["position_liste_attente"] is None
    # L'inscription est conservée en base, au statut ANNULEE.
    inscription.refresh_from_db()
    assert inscription.statut == Etat.ANNULEE
    evenement.refresh_from_db()
    assert evenement.statut == Statut.PUBLIE


@pytest.mark.django_db
def test_promotion_depuis_la_liste_d_attente(organisateur, etudiant):
    evenement = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=2)
    Inscription.objects.create(user=etudiant, evenement=evenement)
    inscrire_en_base(evenement, "confirme@usms.ac.ma")
    premier = inscrire_en_base(evenement, "a@usms.ac.ma", Etat.LISTE_ATTENTE)
    deuxieme = inscrire_en_base(evenement, "b@usms.ac.ma", Etat.LISTE_ATTENTE)
    troisieme = inscrire_en_base(evenement, "c@usms.ac.ma", Etat.LISTE_ATTENTE)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 200
    assert reponse.json()["places_restantes"] == 0
    for inscription in (premier, deuxieme, troisieme):
        inscription.refresh_from_db()
    # Le premier de la file prend la place libérée ; les autres avancent.
    assert premier.statut == Etat.CONFIRMEE
    assert position_liste_attente(deuxieme) == 1
    assert position_liste_attente(troisieme) == 2
    # Toujours plein : l'événement reste COMPLET.
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET


@pytest.mark.django_db
def test_positions_recalculees_apres_annulation_en_liste_d_attente(
    organisateur, etudiant
):
    evenement = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=1)
    inscrire_en_base(evenement, "confirme@usms.ac.ma")
    premier = inscrire_en_base(evenement, "a@usms.ac.ma", Etat.LISTE_ATTENTE)
    Inscription.objects.create(
        user=etudiant, evenement=evenement, statut=Etat.LISTE_ATTENTE
    )
    dernier = inscrire_en_base(evenement, "c@usms.ac.ma", Etat.LISTE_ATTENTE)
    assert position_liste_attente(dernier) == 3

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 200
    assert reponse.json()["places_restantes"] == 0
    premier.refresh_from_db()
    dernier.refresh_from_db()
    # Aucune place libérée : personne n'est promu, le dernier avance d'un rang.
    assert premier.statut == Etat.LISTE_ATTENTE
    assert position_liste_attente(premier) == 1
    assert position_liste_attente(dernier) == 2
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET


@pytest.mark.django_db
def test_complet_sans_liste_d_attente_repasse_publie(organisateur, etudiant):
    evenement = creer_evenement(organisateur, statut=Statut.COMPLET, capacite=2)
    Inscription.objects.create(user=etudiant, evenement=evenement)
    inscrire_en_base(evenement, "autre@usms.ac.ma")

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 200
    assert reponse.json()["places_restantes"] == 1
    evenement.refresh_from_db()
    assert evenement.statut == Statut.PUBLIE


@pytest.mark.django_db
def test_sans_capacite_places_illimitees(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=None)
    Inscription.objects.create(user=etudiant, evenement=evenement)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 200
    assert reponse.json()["places_restantes"] is None


@pytest.mark.django_db
def test_evenement_deja_commence_400(organisateur, etudiant):
    evenement = creer_evenement(
        organisateur, date_debut=timezone.now() - timedelta(hours=1)
    )
    inscription = Inscription.objects.create(user=etudiant, evenement=evenement)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 400
    assert reponse.json() == {
        "detail": "Impossible d'annuler : l'événement a déjà commencé."
    }
    inscription.refresh_from_db()
    assert inscription.statut == Etat.CONFIRMEE


@pytest.mark.django_db
@pytest.mark.parametrize(
    "statut, message",
    [
        (Statut.EN_COURS, "Impossible d'annuler : cet événement est en cours."),
        (Statut.TERMINE, "Impossible d'annuler : cet événement est terminé."),
        (Statut.ANNULE, "Impossible d'annuler : cet événement a été annulé."),
    ],
)
def test_statut_ferme_400(organisateur, etudiant, statut, message):
    evenement = creer_evenement(organisateur, statut=statut)
    inscription = Inscription.objects.create(user=etudiant, evenement=evenement)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 400
    assert reponse.json() == {"detail": message}
    inscription.refresh_from_db()
    assert inscription.statut == Etat.CONFIRMEE


@pytest.mark.django_db
def test_evenement_en_revalidation_annulation_possible(organisateur, etudiant):
    # Un événement publié puis modifié repasse EN_ATTENTE (US08) : ses
    # inscrits peuvent toujours annuler.
    evenement = creer_evenement(organisateur, statut=Statut.EN_ATTENTE)
    Inscription.objects.create(user=etudiant, evenement=evenement)

    reponse = annuler(etudiant, evenement)

    assert reponse.status_code == 200
    assert reponse.json()["statut"] == Etat.ANNULEE


@pytest.mark.django_db
def test_reinscription_apres_annulation(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=10)
    premiere = sinscrire(etudiant, evenement).json()

    assert annuler(etudiant, evenement).status_code == 200
    reponse = sinscrire(etudiant, evenement)

    assert reponse.status_code == 201
    data = reponse.json()
    # Même inscription, réactivée.
    assert data["id"] == premiere["id"]
    assert data["statut"] == Etat.CONFIRMEE
    assert data["places_restantes"] == 9


@pytest.mark.django_db
def test_reinscription_apres_promotion_part_en_fin_de_liste(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=1)
    sinscrire(etudiant, evenement)
    promu = creer_utilisateur("promu@usms.ac.ma")
    sinscrire(promu, evenement)
    suivant = creer_utilisateur("suivant@usms.ac.ma")
    sinscrire(suivant, evenement)

    assert annuler(etudiant, evenement).status_code == 200
    reponse = sinscrire(etudiant, evenement)

    assert reponse.status_code == 201
    assert reponse.json()["statut"] == Etat.LISTE_ATTENTE
    assert reponse.json()["position_liste_attente"] == 2
    assert Inscription.objects.get(user=promu).statut == Etat.CONFIRMEE
    evenement.refresh_from_db()
    assert evenement.statut == Statut.COMPLET


@pytest.mark.django_db
def test_mes_inscriptions_affiche_l_annulation(organisateur, etudiant):
    evenement = creer_evenement(organisateur, capacite=10)
    sinscrire(etudiant, evenement)

    annuler(etudiant, evenement)
    reponse = client_pour(etudiant).get("/api/inscriptions/mes/")

    assert reponse.status_code == 200
    [inscription] = reponse.json()
    assert inscription["statut"] == Etat.ANNULEE
    assert inscription["evenement"]["places_restantes"] == 10
