from django.contrib import admin

from .models import Adhesion, Commentaire, Communaute, Publication


class AdhesionInline(admin.TabularInline):
    model = Adhesion
    extra = 0
    autocomplete_fields = ["user"]


@admin.register(Communaute)
class CommunauteAdmin(admin.ModelAdmin):
    list_display = ["nom", "slug", "createur", "date_creation"]
    search_fields = ["nom", "description"]
    prepopulated_fields = {"slug": ["nom"]}
    inlines = [AdhesionInline]


@admin.register(Publication)
class PublicationAdmin(admin.ModelAdmin):
    list_display = ["titre", "communaute", "auteur", "date_creation"]
    list_filter = ["communaute"]
    search_fields = ["titre", "contenu"]
    raw_id_fields = ["auteur", "evenement"]


@admin.register(Commentaire)
class CommentaireAdmin(admin.ModelAdmin):
    list_display = ["id", "publication", "auteur", "supprime", "date_creation"]
    list_filter = ["supprime"]
    search_fields = ["contenu"]
    raw_id_fields = ["publication", "parent", "auteur"]
