"""Espace communautaire de CampusConnect (forum façon Reddit).

- Communaute : groupe thématique que les utilisateurs rejoignent ; son
  créateur en devient modérateur.
- Publication : sujet de discussion dans une communauté, éventuellement
  rattaché à un événement du catalogue.
- Commentaire : réponse à une publication ou à un autre commentaire
  (fil de discussion arborescent).
- VotePublication / VoteCommentaire : vote +1 / -1, un par utilisateur.
"""

from django.conf import settings
from django.db import models

from core.models import CentreInteret, Evenement


class Communaute(models.Model):
    nom = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=70, unique=True)
    description = models.CharField(max_length=500, blank=True)
    centre_interet = models.ForeignKey(
        CentreInteret,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="communautes",
    )
    createur = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="communautes_creees",
    )
    membres = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        through="Adhesion",
        related_name="communautes",
        blank=True,
    )
    date_creation = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["nom"]
        verbose_name = "communauté"
        verbose_name_plural = "communautés"

    def __str__(self):
        return self.nom


class Adhesion(models.Model):
    class Role(models.TextChoices):
        MEMBRE = "MEMBRE", "Membre"
        MODERATEUR = "MODERATEUR", "Modérateur"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="adhesions",
    )
    communaute = models.ForeignKey(
        Communaute, on_delete=models.CASCADE, related_name="adhesions"
    )
    role = models.CharField(max_length=12, choices=Role.choices, default=Role.MEMBRE)
    date_adhesion = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["date_adhesion"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "communaute"], name="adhesion_unique"
            ),
        ]

    def __str__(self):
        return f"{self.user} ∈ {self.communaute}"


class Publication(models.Model):
    communaute = models.ForeignKey(
        Communaute, on_delete=models.CASCADE, related_name="publications"
    )
    # SET_NULL : la discussion reste lisible si le compte est supprimé.
    auteur = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="publications",
    )
    titre = models.CharField(max_length=200)
    contenu = models.TextField(blank=True)
    evenement = models.ForeignKey(
        Evenement,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="publications",
    )
    date_creation = models.DateTimeField(auto_now_add=True)
    date_modification = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date_creation"]
        indexes = [models.Index(fields=["communaute", "-date_creation"])]

    def __str__(self):
        return self.titre


class Commentaire(models.Model):
    publication = models.ForeignKey(
        Publication, on_delete=models.CASCADE, related_name="commentaires"
    )
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="reponses",
    )
    auteur = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="commentaires",
    )
    contenu = models.TextField()
    # Suppression « douce » : les réponses restent attachées au fil.
    supprime = models.BooleanField(default=False)
    date_creation = models.DateTimeField(auto_now_add=True)
    date_modification = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["date_creation"]

    def __str__(self):
        return f"Commentaire de {self.auteur} sur {self.publication}"


class Valeur(models.IntegerChoices):
    POUR = 1, "Pour"
    CONTRE = -1, "Contre"


class VotePublication(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="votes_publications",
    )
    publication = models.ForeignKey(
        Publication, on_delete=models.CASCADE, related_name="votes"
    )
    valeur = models.SmallIntegerField(choices=Valeur.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "publication"], name="vote_publication_unique"
            ),
        ]

    def __str__(self):
        return f"{self.user} {self.valeur:+d} {self.publication}"


class VoteCommentaire(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="votes_commentaires",
    )
    commentaire = models.ForeignKey(
        Commentaire, on_delete=models.CASCADE, related_name="votes"
    )
    valeur = models.SmallIntegerField(choices=Valeur.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "commentaire"], name="vote_commentaire_unique"
            ),
        ]

    def __str__(self):
        return f"{self.user} {self.valeur:+d} {self.commentaire_id}"
