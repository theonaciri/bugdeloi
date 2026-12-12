"""Référence de l'article R314-2 (LEGIARTI000006841665), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre4/article_r314-2.catala_fr"


def ref(i):
    # R. 314-2 : mise en vente ou vente de pneumatiques non conformes ou trop retaillés.
    infraction = i["vente_ou_mise_en_vente_hors_rebut"] and (
        i["pneumatique_non_conforme_r314_1"] or i["retaillage_trop_profond"]
    )
    return {"contravention_quatrième_classe": infraction}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
