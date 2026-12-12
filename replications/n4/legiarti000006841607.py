"""Référence de l'article R312-20 (LEGIARTI000006841607), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre2/section3/article_r312-20.catala_fr"


def ref(i):
    # Largeur max 2,55 m. Matériels TP : limite = largeur du tracteur. Fourrage tiré par traction animale
    # sur trajet exempté (champs, ferme, marché, 25 km) : non applicable (lecture conjonctive).
    if i["matériel_travaux_publics"]:
        lim = i["largeur_tracteur"]
    else:
        lim = Fraction("2.55")
    exempt = bool(i["transport_fourrage_traction_animale"]) and bool(i["trajet_exempté_champs_ferme_marché"])
    infraction = (not exempt) and bool(i["largeur_chargement"] > lim)
    cinq = infraction and bool(i["dépassement_plus_de_20_pourcent"])
    return {
        "infraction_largeur": infraction,
        "amende_cinquième_classe": cinq,
        "amende_quatrième_classe": infraction and not cinq,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
