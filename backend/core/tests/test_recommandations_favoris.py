"""Recommandations d'événements, favoris et nouveaux filtres du catalogue."""

from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from core.models import (
    Categorie,
    CentreInteret,
    Evenement,
    Favori,
    Filiere,
    Preferences,
)
from core.tests.test_inscriptions import (
    Etat,
    Statut,
    client_pour,
    creer_evenement,
    remplir,
)

RECOMMANDES = "/api/evenements/recommandes/"
FAVORIS = "/api/favoris/"
CATALOGUE = "/api/evenements/"


def creer(organisateur, titre="Atelier IA générative", **champs):
    """creer_evenement avec un titre au choix."""
    evenement = creer_evenement(organisateur, **champs)
    evenement.titre = titre
    evenement.save(update_fields=["titre"])
    return evenement


def favori_url(evenement_id):
    return f"/api/evenements/{evenement_id}/favori/"


def test_urls():
    assert reverse("evenements-recommandes") == RECOMMANDES
    assert reverse("favoris") == FAVORIS
    assert reverse("evenement-favori", args=[4]) == favori_url(4)


def centre(slug):
    return CentreInteret.objects.get(slug=slug)


def titres(response):
    return [e["titre"] for e in response.json()]


@pytest.fixture
def preferences(etudiant):
    prefs = Preferences.objects.create(
        user=etudiant,
        filiere=Filiere.objects.get(abrv="SMI"),
        statut_quiz=Preferences.StatutQuiz.COMPLETE,
    )
    prefs.centres_interet.add(centre("intelligence-artificielle"))
    prefs.categories.add(Categorie.objects.get(nom="Conférence"))
    return prefs


# ---------------------------------------------------------------- recommandations


@pytest.mark.django_db
def test_classement_selon_les_preferences(organisateur, etudiant, preferences):
    proche = timezone.now() + timedelta(days=2)
    sans_lien = creer(organisateur, titre="Tournoi de foot", date_debut=proche)
    ia = creer(
        organisateur,
        titre="Atelier IA",
        date_debut=timezone.now() + timedelta(days=20),
    )
    ia.centres_interet.add(centre("intelligence-artificielle"))
    filiere = creer(
        organisateur,
        titre="Journée SMI",
        date_debut=timezone.now() + timedelta(days=15),
    )
    filiere.filieres.add(Filiere.objects.get(abrv="SMI"))

    response = client_pour(etudiant).get(RECOMMANDES)

    assert response.status_code == 200
    assert titres(response) == ["Atelier IA", "Journée SMI", "Tournoi de foot"]
    raisons = {e["titre"]: e["raison"] for e in response.json()}
    assert raisons == {
        "Atelier IA": "Intelligence artificielle",
        "Journée SMI": "Votre filière",
        "Tournoi de foot": None,
    }
    assert sans_lien.id in {e["id"] for e in response.json()}
    assert {"places_restantes", "image_url", "centres_interet"} <= set(
        response.json()[0]
    )


@pytest.mark.django_db
def test_categorie_choisie_donne_la_raison(organisateur, etudiant, preferences):
    conference = creer(organisateur, titre="Conférence cyber")
    conference.categories.set([Categorie.objects.get(nom="Conférence")])

    (element,) = client_pour(etudiant).get(RECOMMANDES).json()

    assert element["raison"] == "Conférence"


@pytest.mark.django_db
def test_exclut_inscrits_passes_et_non_publics(organisateur, etudiant, preferences):
    inscrit = creer(organisateur, titre="Déjà inscrit")
    remplir(inscrit, 0)
    inscrit.inscriptions.create(user=etudiant, statut=Etat.CONFIRMEE)
    creer(organisateur, titre="Brouillon", statut=Statut.BROUILLON)
    creer(organisateur, titre="Terminé", statut=Statut.TERMINE)
    creer(
        organisateur,
        titre="Commencé",
        date_debut=timezone.now() - timedelta(hours=1),
    )
    annule = creer(organisateur, titre="Annulation réinscriptible")
    annule.inscriptions.create(user=etudiant, statut=Etat.ANNULEE)

    response = client_pour(etudiant).get(RECOMMANDES)

    assert titres(response) == ["Annulation réinscriptible"]


@pytest.mark.django_db
def test_sans_preferences_par_date_et_limite(organisateur, etudiant):
    for jours in (9, 3, 6):
        creer(
            organisateur,
            titre=f"J+{jours}",
            date_debut=timezone.now() + timedelta(days=jours),
        )

    response = client_pour(etudiant).get(RECOMMANDES, {"limite": 2})

    assert titres(response) == ["J+3", "J+6"]


@pytest.mark.django_db
def test_evenement_complet_moins_recommande(organisateur, etudiant):
    debut = timezone.now() + timedelta(days=5)
    complet = creer(
        organisateur,
        titre="Complet",
        statut=Statut.COMPLET,
        capacite=1,
        date_debut=debut,
    )
    remplir(complet, 1)
    creer(organisateur, titre="Places libres", date_debut=debut)

    assert titres(client_pour(etudiant).get(RECOMMANDES)) == [
        "Places libres",
        "Complet",
    ]


@pytest.mark.django_db
def test_recommandations_reservees_aux_etudiants(organisateur):
    assert client_pour().get(RECOMMANDES).status_code == 401
    assert client_pour(organisateur.user).get(RECOMMANDES).status_code == 403


# ---------------------------------------------------------------- favoris


@pytest.mark.django_db
def test_ajouter_lister_retirer_un_favori(organisateur, etudiant):
    evenement = creer(organisateur)
    client = client_pour(etudiant)

    premier = client.post(favori_url(evenement.id))
    second = client.post(favori_url(evenement.id))

    assert premier.status_code == 201
    assert premier.json() == {"evenement": evenement.id, "favori": True}
    assert second.status_code == 200
    assert Favori.objects.filter(user=etudiant).count() == 1

    liste = client.get(FAVORIS)
    assert liste.status_code == 200
    assert [e["id"] for e in liste.json()] == [evenement.id]
    assert liste.json()[0]["places_restantes"] == 40

    assert client.delete(favori_url(evenement.id)).status_code == 204
    assert client.delete(favori_url(evenement.id)).status_code == 204
    assert client.get(FAVORIS).json() == []


@pytest.mark.django_db
def test_favoris_du_plus_recent_au_plus_ancien(organisateur, etudiant):
    premier = creer(organisateur, titre="Premier")
    second = creer(organisateur, titre="Second")
    client = client_pour(etudiant)
    client.post(favori_url(premier.id))
    client.post(favori_url(second.id))

    assert titres(client.get(FAVORIS)) == ["Second", "Premier"]


@pytest.mark.django_db
def test_favori_evenement_non_public(organisateur, etudiant):
    brouillon = creer(organisateur, statut=Statut.BROUILLON)

    response = client_pour(etudiant).post(favori_url(brouillon.id))

    assert response.status_code == 404
    assert client_pour(etudiant).post(favori_url(999999)).status_code == 404


@pytest.mark.django_db
def test_favoris_sans_jeton(organisateur):
    evenement = creer(organisateur)

    assert client_pour().get(FAVORIS).status_code == 401
    assert client_pour().post(favori_url(evenement.id)).status_code == 401


@pytest.mark.django_db
def test_favoris_ouverts_a_tout_utilisateur_connecte(organisateur):
    evenement = creer(organisateur)

    response = client_pour(organisateur.user).post(favori_url(evenement.id))

    assert response.status_code == 201


# ---------------------------------------------------------------- catalogue


@pytest.mark.django_db
def test_catalogue_filtre_par_centre(organisateur):
    ia = creer(organisateur, titre="IA")
    ia.centres_interet.add(centre("intelligence-artificielle"))
    creer(organisateur, titre="Sport")

    body = client_pour().get(CATALOGUE, {"centre": "intelligence-artificielle"}).json()

    assert [e["titre"] for e in body["results"]] == ["IA"]
    assert body["results"][0]["centres_interet"] == [
        {
            "id": centre("intelligence-artificielle").id,
            "nom": "Intelligence artificielle",
            "slug": "intelligence-artificielle",
        }
    ]


@pytest.mark.django_db
def test_catalogue_filtre_par_dates(organisateur):
    maintenant = timezone.localtime()
    for jours in (1, 3, 8):
        creer(
            organisateur,
            titre=f"J+{jours}",
            date_debut=maintenant + timedelta(days=jours),
        )
    du = (maintenant + timedelta(days=1)).date().isoformat()
    au = (maintenant + timedelta(days=4)).date().isoformat()

    body = client_pour().get(CATALOGUE, {"du": du, "au": au}).json()

    assert [e["titre"] for e in body["results"]] == ["J+1", "J+3"]
    assert client_pour().get(CATALOGUE, {"du": "hier"}).json()["count"] == 0


@pytest.mark.django_db
def test_catalogue_disponibles_uniquement(organisateur):
    complet = creer(organisateur, titre="Complet", statut=Statut.COMPLET, capacite=1)
    remplir(complet, 1)
    creer(organisateur, titre="Libre")
    sans_limite = creer(organisateur, titre="Sans limite", capacite=None)

    body = client_pour().get(CATALOGUE, {"disponibles": "1"}).json()

    assert {e["titre"] for e in body["results"]} == {"Libre", "Sans limite"}
    assert sans_limite.capacite is None


@pytest.mark.django_db
def test_detail_expose_les_champs_de_la_page(organisateur):
    evenement = creer(
        organisateur,
        image_url="https://images.unsplash.com/photo-1?w=1200",
        image_credit="Jane Doe / Unsplash",
        niveau="Débutant",
        prerequis="Aucun",
        programme=[{"heure": "14:00", "titre": "Accueil"}],
    )
    evenement.filieres.add(Filiere.objects.get(abrv="SMI"))

    body = client_pour().get(f"/api/evenements/{evenement.id}/").json()

    assert body["image_url"] == "https://images.unsplash.com/photo-1?w=1200"
    assert body["image_credit"] == "Jane Doe / Unsplash"
    assert body["niveau"] == "Débutant"
    assert body["programme"] == [{"heure": "14:00", "titre": "Accueil"}]
    assert body["filieres"][0]["abrv"] == "SMI"


@pytest.mark.django_db
def test_programme_invalide_a_la_creation(organisateur):
    debut = timezone.now() + timedelta(days=5)
    response = client_pour(organisateur.user).post(
        CATALOGUE,
        {
            "titre": "Atelier",
            "description": "Description.",
            "lieu": "Salle 1",
            "date_debut": debut.isoformat(),
            "date_fin": (debut + timedelta(hours=2)).isoformat(),
            "capacite": 20,
            "categories": [Categorie.objects.get(nom="Atelier").id],
            "programme": [{"heure": "10:00"}],
        },
        format="json",
    )

    assert response.status_code == 400
    assert response.json() == {"programme": ["Chaque étape doit avoir un titre."]}
    assert not Evenement.objects.filter(titre="Atelier").exists()
