"""Tests de l'espace communautaire : communautés, publications,
commentaires, votes et modération."""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from communaute.models import Adhesion, Commentaire, Communaute, Publication
from core.models import Evenement, Organisateur

User = get_user_model()

COMMUNAUTES = "/api/communautes/"
PUBLICATIONS = "/api/publications/"


def creer_utilisateur(email, role=User.Role.ETUDIANT, prenom="Amina"):
    return User.objects.create_user(
        email=email,
        password="Campus-Connect-2026!",
        first_name=prenom,
        last_name="Benali",
        role=role,
    )


def client_pour(user=None):
    client = APIClient()
    client.default_format = "json"  # L'API n'accepte que du JSON.
    if user is not None:
        client.force_authenticate(user)
    return client


@pytest.fixture
def amina(db):
    return creer_utilisateur("amina@usms.ac.ma")


@pytest.fixture
def karim(db):
    return creer_utilisateur("karim@usms.ac.ma", prenom="Karim")


@pytest.fixture
def communaute(amina):
    """Communauté créée par Amina (modératrice) via l'API."""
    reponse = client_pour(amina).post(
        COMMUNAUTES, {"nom": "Club Robotique", "description": "On construit."}
    )
    assert reponse.status_code == 201, reponse.data
    return Communaute.objects.get(slug=reponse.data["slug"])


def publier(user, communaute, **extra):
    data = {"communaute": communaute.slug, "titre": "Qui vient ?", **extra}
    return client_pour(user).post(PUBLICATIONS, data)


# ---------------------------------------------------------------------------
# Communautés
# ---------------------------------------------------------------------------
def test_creer_communaute_rend_le_createur_moderateur(amina, communaute):
    assert communaute.slug == "club-robotique"
    adhesion = Adhesion.objects.get(user=amina, communaute=communaute)
    assert adhesion.role == Adhesion.Role.MODERATEUR

    data = client_pour(amina).get(f"{COMMUNAUTES}club-robotique/").data
    assert data["est_membre"] is True
    assert data["est_moderateur"] is True
    assert data["nb_membres"] == 1


def test_creer_communaute_exige_un_compte(db):
    reponse = client_pour().post(COMMUNAUTES, {"nom": "Anonymes"})
    assert reponse.status_code == 401


def test_nom_de_communaute_unique_sans_casse(amina, communaute, karim):
    reponse = client_pour(karim).post(COMMUNAUTES, {"nom": "club robotique"})
    assert reponse.status_code == 400
    assert reponse.data["nom"] == ["Une communauté porte déjà ce nom."]


def test_slug_dedoublonne(amina, communaute):
    reponse = client_pour(amina).post(COMMUNAUTES, {"nom": "Club-Robotique !"})
    assert reponse.status_code == 201
    assert reponse.data["slug"] == "club-robotique-2"


def test_liste_publique_recherche_et_mes_communautes(amina, karim, communaute):
    anonyme = client_pour().get(COMMUNAUTES, {"q": "robot"}).data
    assert [c["slug"] for c in anonyme] == ["club-robotique"]
    assert anonyme[0]["est_membre"] is False

    assert client_pour(karim).get(COMMUNAUTES, {"mes": "1"}).data == []
    mes = client_pour(amina).get(COMMUNAUTES, {"mes": "1"}).data
    assert [c["slug"] for c in mes] == ["club-robotique"]


def test_rejoindre_et_quitter(karim, communaute):
    client = client_pour(karim)
    url = f"{COMMUNAUTES}{communaute.slug}/adhesion/"

    reponse = client.post(url)
    assert reponse.status_code == 201
    assert reponse.data["est_membre"] is True
    assert reponse.data["nb_membres"] == 2
    assert client.post(url).status_code == 200  # idempotent

    reponse = client.delete(url)
    assert reponse.status_code == 200
    assert reponse.data["est_membre"] is False
    assert reponse.data["nb_membres"] == 1


def test_communaute_introuvable(karim):
    reponse = client_pour(karim).post(f"{COMMUNAUTES}inexistante/adhesion/")
    assert reponse.status_code == 404
    assert reponse.data["detail"] == "Communauté introuvable."


# ---------------------------------------------------------------------------
# Publications
# ---------------------------------------------------------------------------
def test_publier_reserve_aux_membres(karim, communaute):
    reponse = publier(karim, communaute)
    assert reponse.status_code == 403
    assert reponse.data["detail"] == "Rejoignez la communauté pour y publier."

    client_pour(karim).post(f"{COMMUNAUTES}{communaute.slug}/adhesion/")
    reponse = publier(karim, communaute, contenu="  Atelier samedi.  ")
    assert reponse.status_code == 201
    assert reponse.data["contenu"] == "Atelier samedi."
    assert reponse.data["auteur"] == {
        "id": karim.pk,
        "nom": "Karim B.",
        "role": "ETUDIANT",
    }
    assert "email" not in str(reponse.data["auteur"])


def test_publication_liee_a_un_evenement_public_seulement(amina, communaute):
    user = creer_utilisateur("bde@fpk.org", role=User.Role.ORGANISATEUR)
    organisateur = Organisateur.objects.create(user=user)
    publie = Evenement.objects.create(
        titre="Hackathon",
        lieu="FPK",
        organisateur=organisateur,
        statut=Evenement.Statut.PUBLIE,
    )
    brouillon = Evenement.objects.create(
        titre="Secret", lieu="FPK", organisateur=organisateur
    )

    reponse = publier(amina, communaute, evenement=publie.pk)
    assert reponse.status_code == 201
    assert reponse.data["evenement_detail"]["titre"] == "Hackathon"

    reponse = publier(amina, communaute, evenement=brouillon.pk)
    assert reponse.status_code == 400
    assert reponse.data["evenement"] == ["Événement introuvable."]

    fil = client_pour().get(PUBLICATIONS, {"evenement": publie.pk}).data
    assert fil["count"] == 1


def test_fil_tri_et_abonnements(amina, karim, communaute):
    autre = Communaute.objects.create(nom="Échecs", slug="echecs")
    Adhesion.objects.create(user=karim, communaute=autre)
    p1 = Publication.objects.create(communaute=communaute, auteur=amina, titre="Un")
    p2 = Publication.objects.create(communaute=communaute, auteur=amina, titre="Deux")
    p3 = Publication.objects.create(communaute=autre, auteur=karim, titre="Trois")
    client_pour(karim).post(f"{PUBLICATIONS}{p1.pk}/vote/", {"valeur": 1})
    client_pour(amina).post(f"{PUBLICATIONS}{p1.pk}/vote/", {"valeur": 1})
    client_pour(karim).post(f"{PUBLICATIONS}{p2.pk}/vote/", {"valeur": -1})
    Commentaire.objects.create(publication=p3, auteur=karim, contenu="!")

    def ids(client, **params):
        return [p["id"] for p in client.get(PUBLICATIONS, params).data["results"]]

    anonyme = client_pour()
    assert ids(anonyme) == [p3.pk, p2.pk, p1.pk]
    assert ids(anonyme, tri="populaire") == [p1.pk, p3.pk, p2.pk]
    assert ids(anonyme, tri="commentes")[0] == p3.pk
    assert ids(anonyme, communaute=communaute.slug) == [p2.pk, p1.pk]
    assert ids(client_pour(amina), fil="abonnements") == [p2.pk, p1.pk]
    assert ids(client_pour(karim), fil="abonnements") == [p3.pk]
    assert ids(anonyme, fil="abonnements") == []
    assert ids(anonyme, q="deux") == [p2.pk]

    publication = client_pour(karim).get(f"{PUBLICATIONS}{p1.pk}/").data
    assert publication["score"] == 2
    assert publication["mon_vote"] == 1
    assert publication["peut_supprimer"] is False


def test_vote_publication_change_et_annule(amina, communaute):
    p = Publication.objects.create(communaute=communaute, auteur=amina, titre="Vote")
    client = client_pour(amina)
    url = f"{PUBLICATIONS}{p.pk}/vote/"

    assert client.post(url, {"valeur": 1}).data == {"score": 1, "mon_vote": 1}
    assert client.post(url, {"valeur": -1}).data == {"score": -1, "mon_vote": -1}
    assert client.post(url, {"valeur": 0}).data == {"score": 0, "mon_vote": 0}
    assert client.post(url, {"valeur": 5}).status_code == 400
    assert client_pour().post(url, {"valeur": 1}).status_code == 401


def test_modifier_publication_reserve_a_l_auteur(amina, karim, communaute):
    p = Publication.objects.create(communaute=communaute, auteur=amina, titre="Avant")
    url = f"{PUBLICATIONS}{p.pk}/"

    assert client_pour(karim).patch(url, {"titre": "Pirate"}).status_code == 403
    reponse = client_pour(amina).patch(url, {"titre": "Après", "communaute": "x"})
    assert reponse.status_code == 200
    assert reponse.data["titre"] == "Après"
    assert reponse.data["communaute"] == communaute.slug


def test_supprimer_publication_auteur_moderateur_ou_admin(amina, karim, communaute):
    Adhesion.objects.create(user=karim, communaute=communaute)
    zineb = creer_utilisateur("zineb@usms.ac.ma", prenom="Zineb")
    admin = creer_utilisateur("admin@usms.ac.ma", role=User.Role.ADMIN)

    def nouvelle():
        return Publication.objects.create(
            communaute=communaute, auteur=karim, titre="Hors sujet"
        )

    p = nouvelle()
    assert client_pour(zineb).delete(f"{PUBLICATIONS}{p.pk}/").status_code == 403
    assert client_pour(karim).delete(f"{PUBLICATIONS}{p.pk}/").status_code == 204
    p = nouvelle()  # Amina modère la communauté.
    assert client_pour(amina).delete(f"{PUBLICATIONS}{p.pk}/").status_code == 204
    p = nouvelle()
    assert client_pour(admin).delete(f"{PUBLICATIONS}{p.pk}/").status_code == 204
    assert not Publication.objects.exists()


def test_publication_introuvable(db):
    reponse = client_pour().get(f"{PUBLICATIONS}999/")
    assert reponse.status_code == 404
    assert reponse.data["detail"] == "Publication introuvable."


# ---------------------------------------------------------------------------
# Commentaires
# ---------------------------------------------------------------------------
def test_fil_de_commentaires_arborescent(amina, karim, communaute):
    p = Publication.objects.create(communaute=communaute, auteur=amina, titre="Fil")
    url = f"{PUBLICATIONS}{p.pk}/commentaires/"

    # Commenter ne demande pas d'être membre.
    racine = client_pour(karim).post(url, {"contenu": "Je viens !"})
    assert racine.status_code == 201
    reponse = client_pour(amina).post(
        url, {"contenu": "Super", "parent": racine.data["id"]}
    )
    assert reponse.status_code == 201
    assert reponse.data["parent"] == racine.data["id"]

    fil = client_pour().get(url).data
    assert [(c["contenu"], c["parent"]) for c in fil] == [
        ("Je viens !", None),
        ("Super", racine.data["id"]),
    ]
    assert client_pour().get(f"{PUBLICATIONS}{p.pk}/").data["nb_commentaires"] == 2


def test_commentaire_vide_ou_parent_d_une_autre_publication(amina, communaute):
    p1 = Publication.objects.create(communaute=communaute, auteur=amina, titre="A")
    p2 = Publication.objects.create(communaute=communaute, auteur=amina, titre="B")
    ailleurs = Commentaire.objects.create(publication=p2, auteur=amina, contenu="x")
    client = client_pour(amina)
    url = f"{PUBLICATIONS}{p1.pk}/commentaires/"

    assert client.post(url, {"contenu": "   "}).status_code == 400
    reponse = client.post(url, {"contenu": "ok", "parent": ailleurs.pk})
    assert reponse.status_code == 400
    assert reponse.data["parent"] == [
        "Ce commentaire n'appartient pas à cette publication."
    ]
    assert client_pour().post(url, {"contenu": "anonyme"}).status_code == 401


def test_supprimer_commentaire_garde_les_reponses(amina, karim, communaute):
    p = Publication.objects.create(communaute=communaute, auteur=amina, titre="Fil")
    racine = Commentaire.objects.create(publication=p, auteur=karim, contenu="Avis")
    Commentaire.objects.create(publication=p, auteur=amina, contenu="Ok", parent=racine)
    zineb = creer_utilisateur("zineb@usms.ac.ma", prenom="Zineb")

    url = f"/api/commentaires/{racine.pk}/"
    assert client_pour(zineb).delete(url).status_code == 403
    assert client_pour(karim).delete(url).status_code == 204

    fil = client_pour().get(f"{PUBLICATIONS}{p.pk}/commentaires/").data
    assert fil[0]["supprime"] is True
    assert fil[0]["contenu"] == ""
    assert fil[0]["auteur"] is None
    assert fil[1]["contenu"] == "Ok"
    assert client_pour(karim).delete(url).status_code == 404
    assert client_pour().get(f"{PUBLICATIONS}{p.pk}/").data["nb_commentaires"] == 1


def test_modifier_et_voter_commentaire(amina, karim, communaute):
    p = Publication.objects.create(communaute=communaute, auteur=amina, titre="Fil")
    c = Commentaire.objects.create(publication=p, auteur=karim, contenu="Typo")

    url = f"/api/commentaires/{c.pk}/"
    assert client_pour(amina).patch(url, {"contenu": "Hack"}).status_code == 403
    reponse = client_pour(karim).patch(url, {"contenu": "Corrigé"})
    assert reponse.status_code == 200
    assert reponse.data["contenu"] == "Corrigé"

    vote = client_pour(amina).post(f"{url}vote/", {"valeur": 1})
    assert vote.data == {"score": 1, "mon_vote": 1}
    fil = client_pour(amina).get(f"{PUBLICATIONS}{p.pk}/commentaires/").data
    assert fil[0]["score"] == 1
    assert fil[0]["mon_vote"] == 1
    # Amina modère la communauté : elle peut supprimer le commentaire de Karim.
    assert fil[0]["peut_supprimer"] is True


def test_communautes_par_defaut(db):
    assert Communaute.objects.filter(slug="vie-etudiante").exists()
