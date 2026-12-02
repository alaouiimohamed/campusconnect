from django.utils.text import slugify
from rest_framework import serializers

from core.models import CentreInteret, Evenement
from core.statuts import STATUTS_PUBLICS

from .models import Commentaire, Communaute, Publication
from .permissions import peut_moderer

MESSAGES_TEXTE = {
    "required": "Ce champ est obligatoire.",
    "blank": "Ce champ ne peut pas être vide.",
    "null": "Ce champ ne peut pas être vide.",
    "max_length": "Ce champ ne doit pas dépasser {max_length} caractères.",
}

CONTENU_MAX = 10_000
COMMENTAIRE_MAX = 5_000


def auteur_public(user):
    """Nom affiché d'un auteur, sans son email : « Amina B. »."""
    if user is None:
        return None
    nom = (user.first_name or "").strip()
    initiale = (user.last_name or "").strip()[:1]
    affiche = f"{nom} {initiale}.".strip() if initiale else nom
    return {"id": user.pk, "nom": affiche or "Membre", "role": user.role}


class CommunauteSerializer(serializers.ModelSerializer):
    nb_membres = serializers.IntegerField(read_only=True, default=0)
    nb_publications = serializers.IntegerField(read_only=True, default=0)
    est_membre = serializers.BooleanField(read_only=True, default=False)
    est_moderateur = serializers.BooleanField(read_only=True, default=False)
    centre_interet = serializers.PrimaryKeyRelatedField(
        queryset=CentreInteret.objects.all(), allow_null=True, required=False
    )
    centre_interet_nom = serializers.CharField(
        source="centre_interet.nom", read_only=True, default=None
    )
    nom = serializers.CharField(
        max_length=60, min_length=3, error_messages=MESSAGES_TEXTE
    )
    description = serializers.CharField(
        max_length=500, required=False, allow_blank=True, error_messages=MESSAGES_TEXTE
    )

    class Meta:
        model = Communaute
        fields = [
            "id",
            "nom",
            "slug",
            "description",
            "centre_interet",
            "centre_interet_nom",
            "date_creation",
            "nb_membres",
            "nb_publications",
            "est_membre",
            "est_moderateur",
        ]
        read_only_fields = ["slug", "date_creation"]

    def validate_nom(self, value):
        value = " ".join(value.split())
        if not slugify(value):
            raise serializers.ValidationError(
                "Le nom doit contenir au moins une lettre ou un chiffre."
            )
        if Communaute.objects.filter(nom__iexact=value).exists():
            raise serializers.ValidationError("Une communauté porte déjà ce nom.")
        return value

    def validate_description(self, value):
        return value.strip()


class EvenementResumeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Evenement
        fields = ["id", "titre", "date_debut", "lieu", "image_url"]


class PublicationSerializer(serializers.ModelSerializer):
    communaute = serializers.SlugRelatedField(
        slug_field="slug", queryset=Communaute.objects.all()
    )
    communaute_nom = serializers.CharField(source="communaute.nom", read_only=True)
    auteur = serializers.SerializerMethodField()
    evenement = serializers.PrimaryKeyRelatedField(
        queryset=Evenement.objects.filter(statut__in=STATUTS_PUBLICS),
        allow_null=True,
        required=False,
        error_messages={"does_not_exist": "Événement introuvable."},
    )
    evenement_detail = EvenementResumeSerializer(source="evenement", read_only=True)
    titre = serializers.CharField(
        max_length=200, min_length=3, error_messages=MESSAGES_TEXTE
    )
    contenu = serializers.CharField(
        max_length=CONTENU_MAX,
        required=False,
        allow_blank=True,
        error_messages=MESSAGES_TEXTE,
    )
    score = serializers.IntegerField(read_only=True, default=0)
    nb_commentaires = serializers.IntegerField(read_only=True, default=0)
    mon_vote = serializers.IntegerField(read_only=True, default=0)
    peut_supprimer = serializers.SerializerMethodField()

    class Meta:
        model = Publication
        fields = [
            "id",
            "communaute",
            "communaute_nom",
            "auteur",
            "titre",
            "contenu",
            "evenement",
            "evenement_detail",
            "date_creation",
            "date_modification",
            "score",
            "nb_commentaires",
            "mon_vote",
            "peut_supprimer",
        ]
        read_only_fields = ["date_creation", "date_modification"]

    def get_auteur(self, obj):
        return auteur_public(obj.auteur)

    def get_peut_supprimer(self, obj):
        return peut_moderer(
            self.context["request"].user,
            obj,
            obj.communaute_id,
            self.context["moderees"],
        )

    def validate_titre(self, value):
        return value.strip()

    def validate_contenu(self, value):
        return value.strip()


class PublicationUpdateSerializer(PublicationSerializer):
    """Modification par l'auteur : titre et contenu seulement (la communauté
    et l'événement, déclarés explicitement, sont redéclarés en lecture seule)."""

    communaute = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    evenement = serializers.PrimaryKeyRelatedField(read_only=True)


class CommentaireSerializer(serializers.ModelSerializer):
    auteur = serializers.SerializerMethodField()
    parent = serializers.PrimaryKeyRelatedField(
        queryset=Commentaire.objects.all(),
        allow_null=True,
        required=False,
        error_messages={"does_not_exist": "Commentaire introuvable."},
    )
    contenu = serializers.CharField(
        max_length=COMMENTAIRE_MAX, error_messages=MESSAGES_TEXTE
    )
    score = serializers.IntegerField(read_only=True, default=0)
    mon_vote = serializers.IntegerField(read_only=True, default=0)
    peut_supprimer = serializers.SerializerMethodField()

    class Meta:
        model = Commentaire
        fields = [
            "id",
            "parent",
            "auteur",
            "contenu",
            "supprime",
            "date_creation",
            "date_modification",
            "score",
            "mon_vote",
            "peut_supprimer",
        ]
        read_only_fields = ["supprime", "date_creation", "date_modification"]

    def get_auteur(self, obj):
        return None if obj.supprime else auteur_public(obj.auteur)

    def get_peut_supprimer(self, obj):
        if obj.supprime:
            return False
        return peut_moderer(
            self.context["request"].user,
            obj,
            self.context["communaute_id"],
            self.context["moderees"],
        )

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.supprime:
            data["contenu"] = ""
        return data

    def validate_contenu(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Ce champ ne peut pas être vide.")
        return value

    def validate_parent(self, value):
        publication = self.context.get("publication")
        if value is not None and publication and value.publication_id != publication.pk:
            raise serializers.ValidationError(
                "Ce commentaire n'appartient pas à cette publication."
            )
        if value is not None and value.supprime:
            raise serializers.ValidationError(
                "Impossible de répondre à un commentaire supprimé."
            )
        return value


class VoteSerializer(serializers.Serializer):
    valeur = serializers.ChoiceField(
        choices=[1, -1, 0],
        error_messages={"invalid_choice": "Le vote doit valoir 1, -1 ou 0."},
    )
