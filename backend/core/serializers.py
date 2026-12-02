from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from .inscriptions import places_restantes, position_liste_attente
from .models import (
    Categorie,
    CentreInteret,
    Evenement,
    Filiere,
    Inscription,
    Paiement,
    Preferences,
)
from .statuts import STATUTS_A_REVALIDER

# Statuts qu'un organisateur peut choisir à la création :
# « Enregistrer le brouillon » ou « Soumettre pour validation ».
# Seul l'administrateur publie un événement (PUBLIE).
STATUTS_CREATION = [Evenement.Statut.BROUILLON, Evenement.Statut.EN_ATTENTE]

STATUTS_CATALOGUE = (
    Evenement.Statut.PUBLIE,
    Evenement.Statut.COMPLET,
    Evenement.Statut.EN_COURS,
)

MESSAGES_TEXTE = {
    "required": "Ce champ est obligatoire.",
    "blank": "Ce champ ne peut pas être vide.",
    "null": "Ce champ ne peut pas être vide.",
    "max_length": "Ce champ ne doit pas dépasser {max_length} caractères.",
}

MESSAGES_DATE = {
    "required": "Ce champ est obligatoire.",
    "null": "Ce champ ne peut pas être vide.",
    "invalid": "Date invalide : utilisez le format ISO 8601, "
    "par exemple 2026-12-15T14:00:00+01:00.",
}


class CategorieResumeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Categorie
        fields = ["id", "nom"]


class CentreInteretSerializer(serializers.ModelSerializer):
    class Meta:
        model = CentreInteret
        fields = ["id", "nom", "slug"]


class FiliereSerializer(serializers.ModelSerializer):
    class Meta:
        model = Filiere
        fields = ["id", "nom", "abrv"]


def _programme_valide(value):
    """Programme : liste de {"heure": "14:00", "titre": "…"} (20 étapes au plus)."""
    if not isinstance(value, list):
        raise serializers.ValidationError("Envoyez une liste d'étapes.")
    if len(value) > 20:
        raise serializers.ValidationError("20 étapes au plus.")
    etapes = []
    for etape in value:
        if not isinstance(etape, dict):
            raise serializers.ValidationError(
                "Chaque étape doit contenir « heure » et « titre »."
            )
        heure = str(etape.get("heure", "")).strip()[:10]
        titre = str(etape.get("titre", "")).strip()[:150]
        if not titre:
            raise serializers.ValidationError("Chaque étape doit avoir un titre.")
        etapes.append({"heure": heure, "titre": titre})
    return etapes


class CategorieSerializer(serializers.ModelSerializer):
    nom = serializers.CharField(
        max_length=100,
        trim_whitespace=True,
        error_messages={
            "required": "Ce champ est obligatoire.",
            "blank": "Ce champ ne peut pas être vide.",
            "max_length": "Ce champ ne doit pas dépasser 100 caractères.",
        },
    )
    description = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        trim_whitespace=True,
        error_messages={
            "blank": "Ce champ peut être vide.",
            "max_length": "Ce champ ne doit pas dépasser 255 caractères.",
        },
    )
    abrv = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        trim_whitespace=True,
        error_messages={
            "blank": "Ce champ peut être vide.",
            "max_length": "Ce champ ne doit pas dépasser 50 caractères.",
        },
    )

    class Meta:
        model = Categorie
        fields = ["id", "nom", "description", "abrv"]
        read_only_fields = ["id"]

    def validate_nom(self, value):
        nom = value.strip()
        categories = Categorie.objects.filter(nom__iexact=nom)
        if self.instance is not None:
            categories = categories.exclude(pk=self.instance.pk)
        if categories.exists():
            raise serializers.ValidationError("Une catégorie existe déjà avec ce nom.")
        return nom


def _organisateur(organisateur):
    user = organisateur.user
    return {
        "id": user.id,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "organisation": organisateur.organisation,
    }


class EvenementCreateSerializer(serializers.ModelSerializer):
    """Création d'un événement (US07).

    L'organisateur n'est jamais lu dans le corps de la requête : la vue le
    déduit de l'utilisateur connecté. La photo de couverture fera l'objet
    d'une tâche séparée.
    """

    titre = serializers.CharField(max_length=150, error_messages=MESSAGES_TEXTE)
    description = serializers.CharField(error_messages=MESSAGES_TEXTE)
    lieu = serializers.CharField(max_length=150, error_messages=MESSAGES_TEXTE)
    date_debut = serializers.DateTimeField(error_messages=MESSAGES_DATE)
    date_fin = serializers.DateTimeField(error_messages=MESSAGES_DATE)
    capacite = serializers.IntegerField(
        min_value=1,
        error_messages={
            "required": "Ce champ est obligatoire.",
            "null": "Ce champ ne peut pas être vide.",
            "invalid": "Saisissez un nombre entier.",
            "min_value": "La capacité doit être supérieure à 0.",
            "max_string_length": "Valeur trop grande.",
        },
    )
    prix = serializers.DecimalField(
        max_digits=8,
        decimal_places=2,
        min_value=Decimal("0.01"),
        required=False,
        allow_null=True,
    )
    is_paid = serializers.SerializerMethodField()
    categories = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=Categorie.objects.all(),
        allow_empty=False,
        error_messages={
            "required": "Choisissez au moins une catégorie.",
            "null": "Choisissez au moins une catégorie.",
            "empty": "Choisissez au moins une catégorie.",
            "not_a_list": "Envoyez une liste d'identifiants de catégories.",
        },
    )
    image_url = serializers.URLField(
        max_length=1000,
        required=False,
        allow_blank=True,
        error_messages={"invalid": "Saisissez une URL valide."},
    )
    niveau = serializers.CharField(max_length=50, required=False, allow_blank=True)
    prerequis = serializers.CharField(max_length=255, required=False, allow_blank=True)
    programme = serializers.JSONField(required=False)
    centres_interet = serializers.PrimaryKeyRelatedField(
        many=True, queryset=CentreInteret.objects.all(), required=False
    )
    filieres = serializers.PrimaryKeyRelatedField(
        many=True, queryset=Filiere.objects.all(), required=False
    )
    statut = serializers.ChoiceField(
        choices=STATUTS_CREATION,
        default=Evenement.Statut.BROUILLON,
        error_messages={
            "invalid_choice": "Statut invalide : choisissez BROUILLON ou "
            "EN_ATTENTE. Seul l'administrateur publie un événement.",
            "null": "Ce champ ne peut pas être vide.",
        },
    )

    class Meta:
        model = Evenement
        fields = [
            "id",
            "titre",
            "description",
            "date_debut",
            "date_fin",
            "lieu",
            "capacite",
            "prix",
            "is_paid",
            "categories",
            "statut",
            "organisateur",
            "motif_refus",
            "image_url",
            "image_credit",
            "niveau",
            "prerequis",
            "programme",
            "centres_interet",
            "filieres",
        ]
        read_only_fields = ["id", "organisateur", "motif_refus", "image_credit"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Messages en français pour une catégorie inconnue ou mal formée.
        self.fields["categories"].child_relation.error_messages.update(
            {
                "does_not_exist": "Catégorie introuvable : {pk_value}.",
                "incorrect_type": "Identifiant de catégorie invalide.",
            }
        )

    def validate_programme(self, value):
        return _programme_valide(value)

    def get_is_paid(self, instance):
        return instance.prix is not None

    def validate_date_debut(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError(
                "La date de début doit être dans le futur."
            )
        return value

    def validate(self, attrs):
        if attrs["date_fin"] <= attrs["date_debut"]:
            raise serializers.ValidationError(
                {"date_fin": "La date de fin doit être après la date de début."}
            )
        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["categories"] = CategorieResumeSerializer(
            instance.categories.all(), many=True
        ).data
        data["organisateur"] = _organisateur(instance.organisateur)
        data["centres_interet"] = CentreInteretSerializer(
            instance.centres_interet.all(), many=True
        ).data
        data["filieres"] = FiliereSerializer(instance.filieres.all(), many=True).data
        if not instance.motif_refus:
            data.pop("motif_refus", None)
        return data


class EvenementUpdateSerializer(EvenementCreateSerializer):
    """Modification partielle d'un événement (US08), toujours en partial=True.

    Mêmes règles qu'à la création, appliquées aux seuls champs envoyés et
    comparées aux valeurs déjà enregistrées (dates, capacité). L'organisateur
    reste en lecture seule : il n'est jamais modifié par la requête.
    """

    def validate(self, attrs):
        evenement = self.instance
        if evenement.paiements.filter(
            statut=Paiement.Statut.EN_ATTENTE,
            expire_le__gt=timezone.now(),
        ).exists():
            raise serializers.ValidationError(
                {
                    "detail": "Impossible de modifier l'événement pendant une "
                    "réservation de paiement en cours. Réessayez après son "
                    "expiration."
                }
            )

        if "date_debut" in attrs or "date_fin" in attrs:
            debut = attrs.get("date_debut", evenement.date_debut)
            fin = attrs.get("date_fin", evenement.date_fin)
            if debut and fin and fin <= debut:
                raise serializers.ValidationError(
                    {"date_fin": "La date de fin doit être après la date de début."}
                )

        if "capacite" in attrs:
            confirmees = evenement.inscriptions.filter(
                statut=Inscription.Statut.CONFIRMEE
            ).count()
            reservations = evenement.paiements.filter(
                statut=Paiement.Statut.EN_ATTENTE,
                expire_le__gt=timezone.now(),
            ).count()
            if attrs["capacite"] < confirmees + reservations:
                message = (
                    "La capacité ne peut pas être inférieure au nombre "
                    f"de places déjà réservées ({confirmees + reservations})."
                    if reservations
                    else "La capacité ne peut pas être inférieure au nombre "
                    f"d'inscriptions confirmées ({confirmees})."
                )
                raise serializers.ValidationError({"capacite": message})
        return attrs

    def update(self, instance, validated_data):
        if instance.statut in STATUTS_A_REVALIDER and validated_data:
            validated_data["statut"] = Evenement.Statut.EN_ATTENTE
        if validated_data.get("statut") == Evenement.Statut.EN_ATTENTE:
            validated_data["motif_refus"] = ""
        return super().update(instance, validated_data)


class EvenementValidationSerializer(serializers.Serializer):
    """Décision d'un administrateur sur un événement en attente."""

    ACTION_VALIDER = "valider"
    ACTION_REFUSER = "refuser"

    decision = serializers.ChoiceField(
        choices=[ACTION_VALIDER, ACTION_REFUSER],
        error_messages={
            "required": "Ce champ est obligatoire.",
            "blank": "Ce champ ne peut pas être vide.",
            "null": "Ce champ ne peut pas être vide.",
            "invalid_choice": "Décision invalide : choisissez valider ou refuser.",
        },
    )
    motif_refus = serializers.CharField(
        required=False,
        allow_blank=False,
        trim_whitespace=True,
        error_messages={
            "blank": "Le motif de refus ne peut pas être vide.",
            "null": "Le motif de refus ne peut pas être vide.",
        },
    )

    def validate(self, attrs):
        decision = attrs["decision"]
        motif_refus = attrs.get("motif_refus")

        if decision == self.ACTION_VALIDER:
            attrs["motif_refus"] = ""
            return attrs

        if motif_refus is None or not motif_refus:
            raise serializers.ValidationError(
                {"motif_refus": "Le motif de refus est obligatoire."}
            )
        return attrs


class InscriptionSerializer(serializers.ModelSerializer):
    """Réponse de POST /api/evenements/<id>/inscription/ (US09).

    La vue ajoute `places_restantes` et `position_liste_attente`, calculés
    dans la transaction de l'inscription.
    """

    class Meta:
        model = Inscription
        fields = ["id", "evenement", "statut", "date_inscription"]
        read_only_fields = fields


class EvenementResumeSerializer(serializers.ModelSerializer):
    """Événement résumé dans « Mes inscriptions » (US09)."""

    categories = CategorieResumeSerializer(many=True, read_only=True)

    class Meta:
        model = Evenement
        fields = [
            "id",
            "titre",
            "date_debut",
            "date_fin",
            "lieu",
            "statut",
            "capacite",
            "prix",
            "is_paid",
            "categories",
            "image_url",
        ]
        read_only_fields = fields


class MesInscriptionSerializer(serializers.ModelSerializer):
    """Élément de GET /api/inscriptions/mes/ (US09).

    `confirmees` (nombre d'inscriptions confirmées de l'événement) est annoté
    par la vue, pour éviter une requête par inscription.
    """

    evenement = EvenementResumeSerializer(read_only=True)
    position_liste_attente = serializers.SerializerMethodField()

    class Meta:
        model = Inscription
        fields = [
            "id",
            "statut",
            "date_inscription",
            "position_liste_attente",
            "evenement",
        ]
        read_only_fields = fields

    def get_position_liste_attente(self, inscription):
        return position_liste_attente(inscription)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["evenement"]["places_restantes"] = places_restantes(
            instance.evenement,
            getattr(instance, "confirmees", None),
            getattr(instance, "nb_paiements_en_attente", None),
        )
        return data


class MesEvenementSerializer(serializers.ModelSerializer):
    """Élément de GET /api/evenements/mes/ (événements de l'organisateur).

    `confirmees` (nombre d'inscriptions confirmées) est annoté par la vue,
    pour éviter une requête par événement. `motif_refus` n'apparaît que
    lorsqu'il est renseigné, comme dans le détail d'un événement (US14).
    """

    categories = CategorieResumeSerializer(many=True, read_only=True)

    class Meta:
        model = Evenement
        fields = [
            "id",
            "titre",
            "statut",
            "date_debut",
            "date_fin",
            "lieu",
            "categories",
            "motif_refus",
            "image_url",
            "capacite",
            "prix",
            "is_paid",
        ]
        read_only_fields = fields

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["places_restantes"] = places_restantes(
            instance, getattr(instance, "confirmees", None)
        )
        # Nombres d'inscrits pour la liste « Mes événements » et la liste d'attente.
        data["confirmees"] = getattr(instance, "confirmees", None)
        data["liste_attente"] = getattr(instance, "en_attente", None)
        if not instance.motif_refus:
            data.pop("motif_refus", None)
        return data


class EvenementListSerializer(serializers.ModelSerializer):
    """Représentation d'un événement dans le catalogue public (US04)."""

    categories = CategorieResumeSerializer(many=True, read_only=True)
    centres_interet = CentreInteretSerializer(many=True, read_only=True)
    organisateur = serializers.SerializerMethodField()
    places_restantes = serializers.SerializerMethodField()

    class Meta:
        model = Evenement
        fields = [
            "id",
            "titre",
            "description",
            "date_debut",
            "date_fin",
            "lieu",
            "capacite",
            "places_restantes",
            "prix",
            "is_paid",
            "statut",
            "categories",
            "centres_interet",
            "organisateur",
            "image_url",
            "image_credit",
        ]

    def get_organisateur(self, obj):
        return _organisateur(obj.organisateur)

    def get_places_restantes(self, obj):
        # Même calcul que GET /api/evenements/<id>/ (US09), avec le comptage
        # annoté par la vue de liste quand il est disponible.
        return places_restantes(obj, getattr(obj, "nb_inscrits_confirmes", None))


class PreferencesSerializer(serializers.ModelSerializer):
    """Préférences de l'étudiant (quiz de première connexion, profil).

    En écriture : identifiants (filiere, categories, centres_interet) ; en
    lecture : objets résumés. Enregistrer marque le quiz comme complété.
    """

    filiere = serializers.PrimaryKeyRelatedField(
        queryset=Filiere.objects.all(),
        allow_null=True,
        required=False,
        error_messages={
            "does_not_exist": "Filière introuvable.",
            "incorrect_type": "Identifiant de filière invalide.",
        },
    )
    niveau = serializers.ChoiceField(
        choices=Preferences.Niveau.choices,
        allow_blank=True,
        required=False,
        error_messages={"invalid_choice": "Niveau invalide."},
    )
    categories = serializers.PrimaryKeyRelatedField(
        many=True, queryset=Categorie.objects.all(), required=False
    )
    centres_interet = serializers.PrimaryKeyRelatedField(
        many=True, queryset=CentreInteret.objects.all(), required=False
    )

    class Meta:
        model = Preferences
        fields = [
            "filiere",
            "niveau",
            "categories",
            "centres_interet",
            "notif_interets",
            "notif_application",
            "notif_email",
            "rappel_evenements",
            "statut_quiz",
            "date_maj",
        ]
        read_only_fields = ["statut_quiz", "date_maj"]

    def update(self, instance, validated_data):
        validated_data["statut_quiz"] = Preferences.StatutQuiz.COMPLETE
        return super().update(instance, validated_data)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["filiere"] = (
            FiliereSerializer(instance.filiere).data if instance.filiere else None
        )
        data["categories"] = CategorieResumeSerializer(
            instance.categories.all(), many=True
        ).data
        data["centres_interet"] = CentreInteretSerializer(
            instance.centres_interet.all(), many=True
        ).data
        return data
