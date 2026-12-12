"""Référence de l'article L213-6 (LEGIARTI000031008588), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre1/chapitre3/article_l213-6.catala_fr"


def ref(i):
    # Texte : 1 an d'emprisonnement et 15 000 € d'amende ; peines complémentaires distinctes selon la personne.
    infraction = bool(
        (i["exploite_etablissement"] and ((not i["agrement_obtenu"]) or i["suspension_provisoire_violee"]))
        or i["emploie_non_titulaire"]
    )
    pm = bool(i["personne_morale"])
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": 12 if infraction else 0,
        "amende": Fraction(15000) if infraction else Fraction(0),
        "peines_complementaires_personne_physique": bool(infraction and not pm),
        "peines_complementaires_personne_morale": bool(infraction and pm),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
