"""Quiz de première connexion : référentiel, préférences, « passer »,
indicateur quiz_a_faire et modification du profil (nom, prénom)."""

import pytest
from django.urls import reverse

from core.models import Categorie, CentreInteret, Filiere, Preferences
from core.tests.test_inscriptions import User, client_pour

REFERENTIEL = "/api/referentiel/"
PREFERENCES = "/api/preferences/"
PASSER = "/api/preferences/passer/"
ME = "/api/auth/me/"
INTERDIT = {"detail": "Seuls les étudiants ont des préférences et des recommandations."}


def test_urls():
    assert reverse("referentiel") == REFERENTIEL
    assert reverse("preferences") == PREFERENCES
    assert reverse("preferences-passer") == PASSER


@pytest.fixture
def choix(db):
    """Une filière, deux catégories et deux centres d'intérêt (migration 0007)."""
    return {
        "filiere": Filiere.objects.get(abrv="SMI"),
        "categories": list(Categorie.objects.filter(nom__in=["Atelier", "Conférence"])),
        "centres": list(
            CentreInteret.objects.filter(
                slug__in=["intelligence-artificielle", "cybersecurite"]
            )
        ),
    }


# ---------------------------------------------------------------- référentiel


@pytest.mark.django_db
def test_referentiel_public():
    response = client_pour().get(REFERENTIEL)

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"filieres", "niveaux", "categories", "centres_interet"}
    assert {"id", "nom", "abrv"} == set(body["filieres"][0])
    assert "SMI" in {f["abrv"] for f in body["filieres"]}
    assert body["niveaux"][0] == {"code": "L1", "libelle": "Licence 1"}
    assert len(body["centres_interet"]) == 12
    assert {"id", "nom", "slug"} == set(body["centres_interet"][0])
    assert "Atelier" in {c["nom"] for c in body["categories"]}


# ---------------------------------------------------------------- préférences


@pytest.mark.django_db
def test_lecture_cree_des_preferences_vides(etudiant):
    response = client_pour(etudiant).get(PREFERENCES)

    assert response.status_code == 200
    body = response.json()
    assert body["filiere"] is None
    assert body["niveau"] == ""
    assert body["categories"] == []
    assert body["centres_interet"] == []
    assert body["notif_interets"] is True
    assert body["notif_email"] is False
    assert body["statut_quiz"] == "A_FAIRE"
    assert Preferences.objects.filter(user=etudiant).exists()


@pytest.mark.django_db
def test_enregistrement_complete_le_quiz(etudiant, choix):
    response = client_pour(etudiant).put(
        PREFERENCES,
        {
            "filiere": choix["filiere"].id,
            "niveau": "L3",
            "categories": [c.id for c in choix["categories"]],
            "centres_interet": [c.id for c in choix["centres"]],
            "notif_interets": True,
            "notif_application": True,
            "notif_email": True,
            "rappel_evenements": False,
        },
        format="json",
    )

    assert response.status_code == 200
    body = response.json()
    assert body["filiere"] == {
        "id": choix["filiere"].id,
        "nom": "Mathématiques et Informatique",
        "abrv": "SMI",
    }
    assert body["niveau"] == "L3"
    assert {c["nom"] for c in body["categories"]} == {"Atelier", "Conférence"}
    assert {c["slug"] for c in body["centres_interet"]} == {
        "intelligence-artificielle",
        "cybersecurite",
    }
    assert body["notif_email"] is True
    assert body["rappel_evenements"] is False
    assert body["statut_quiz"] == "COMPLETE"


@pytest.mark.django_db
def test_patch_partiel_garde_le_reste(etudiant, choix):
    client = client_pour(etudiant)
    client.put(
        PREFERENCES,
        {"niveau": "M1", "centres_interet": [choix["centres"][0].id]},
        format="json",
    )

    response = client.patch(PREFERENCES, {"niveau": "M2"}, format="json")

    assert response.status_code == 200
    assert response.json()["niveau"] == "M2"
    assert len(response.json()["centres_interet"]) == 1


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("donnees", "champ"),
    [
        ({"niveau": "L9"}, "niveau"),
        ({"filiere": 999999}, "filiere"),
        ({"centres_interet": [999999]}, "centres_interet"),
    ],
)
def test_valeurs_invalides(etudiant, donnees, champ):
    response = client_pour(etudiant).patch(PREFERENCES, donnees, format="json")

    assert response.status_code == 400
    assert champ in response.json()


@pytest.mark.django_db
def test_passer_le_quiz(etudiant):
    response = client_pour(etudiant).post(PASSER)

    assert response.status_code == 200
    assert response.json()["statut_quiz"] == "PASSE"


@pytest.mark.django_db
def test_passer_ne_defait_pas_un_quiz_complete(etudiant):
    client = client_pour(etudiant)
    client.patch(PREFERENCES, {"niveau": "L1"}, format="json")

    response = client.post(PASSER)

    assert response.json()["statut_quiz"] == "COMPLETE"


@pytest.mark.django_db
def test_preferences_sans_jeton():
    assert client_pour().get(PREFERENCES).status_code == 401
    assert client_pour().post(PASSER).status_code == 401


@pytest.mark.django_db
def test_preferences_reservees_aux_etudiants(organisateur):
    response = client_pour(organisateur.user).get(PREFERENCES)

    assert response.status_code == 403
    assert response.json() == INTERDIT


# ---------------------------------------------------------------- quiz_a_faire


@pytest.mark.django_db
def test_quiz_a_faire_suit_le_statut(etudiant):
    client = client_pour(etudiant)
    assert client.get(ME).json()["quiz_a_faire"] is True

    client.post(PASSER)
    assert client.get(ME).json()["quiz_a_faire"] is False


@pytest.mark.django_db
def test_quiz_a_faire_faux_hors_etudiants(organisateur):
    assert client_pour(organisateur.user).get(ME).json()["quiz_a_faire"] is False


# ---------------------------------------------------------------- profil


@pytest.mark.django_db
def test_modifier_nom_et_prenom(etudiant):
    response = client_pour(etudiant).patch(
        ME,
        {"first_name": " Amina ", "last_name": "B.", "email": "autre@usms.ac.ma"},
        format="json",
    )

    assert response.status_code == 200
    assert response.json()["first_name"] == "Amina"
    assert response.json()["last_name"] == "B."
    etudiant.refresh_from_db()
    assert etudiant.last_name == "B."
    # L'e-mail ne se modifie pas depuis le profil.
    assert etudiant.email == "amina.benali@usms.ac.ma"


@pytest.mark.django_db
def test_nom_vide_refuse(etudiant):
    response = client_pour(etudiant).patch(ME, {"first_name": "  "}, format="json")

    assert response.status_code == 400
    assert response.json() == {"first_name": ["Ce champ ne peut pas être vide."]}


@pytest.mark.django_db
def test_profil_sans_jeton():
    assert (
        client_pour().patch(ME, {"first_name": "X"}, format="json").status_code == 401
    )


def test_role_admin_existe():
    # Garde-fou : la permission compare au rôle ETUDIANT.
    assert User.Role.ETUDIANT == "ETUDIANT"
