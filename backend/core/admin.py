from django.contrib import admin

from .models import Categorie, Evenement


@admin.register(Categorie)
class CategorieAdmin(admin.ModelAdmin):
    list_display = ["nom", "abrv", "description"]
    search_fields = ["nom", "abrv", "description"]
    ordering = ["nom"]


@admin.register(Evenement)
class EvenementAdmin(admin.ModelAdmin):
    list_display = ("titre", "statut", "date_debut", "organisateur")
    list_filter = ("statut",)
    search_fields = ("titre",)
