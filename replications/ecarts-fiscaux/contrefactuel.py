#!/usr/bin/env python3
"""Rejoue OpenFisca en changeant une seule convention d'arrondi à la fois (voir README.md).

Usage : contrefactuel.py <variante>, requête IR du pont C0.8 sur stdin, même sortie que lui.

- temoin : aucune intervention, doit redonner le pont C0.8 ;
- demi_haut : `around` et `round_` comptent 0,50 pour 1 au lieu d'aller à l'entier pair ;
- refaction_arrondie : outre-mer seulement, la réfaction est calculée sur la cotisation arrondie à
  l'euro, puis arrondie à l'euro ;
- cumul : les deux.

La cotisation avant réfaction est celle qu'OpenFisca donne au même foyer en métropole. Aucun montant
Catala n'entre dans le calcul. Le pont de C0.8 est réutilisé sans être modifié.
"""

import importlib.util
import json
import sys
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

PONT = Path(__file__).resolve().parent.parent / "c0.8-openfisca" / "compare_openfisca.py"
VARIANTES = {
    "temoin": (False, False),
    "demi_haut": (True, False),
    "refaction_arrondie": (False, True),
    "cumul": (True, True),
}
REFACTIONS = {
    "GuadeloupeMartiniqueRéunion": ("domGmrTaux", "domGmrPlafond"),
    "GuyaneMayotte": ("domGmTaux", "domGmPlafond"),
}


def euro(valeur):
    return Decimal(str(valeur)).quantize(Decimal(1), ROUND_HALF_UP)


def refaction_arrondie(cotisation, taux, plafond):
    return float(euro(min(Decimal(str(plafond)), Decimal(str(taux)) * euro(cotisation))))


def installer(pont, demi_haut, arrondir_refaction):
    situation, evaluer = pont.situation, pont.evaluer_ir_lots
    cotisations = {}

    def situation_modifiee(s, annee, prefix=""):
        entites = situation(s, annee, prefix)
        if s["id"] in cotisations:
            entites["foyers_fiscaux"][f"{prefix}foyer"]["ir_plaf_qf"] = {str(annee): cotisations[s["id"]]}
        return entites

    def evaluer_modifie(tbs, builder, scenarios, annee, variables):
        if demi_haut:
            from numpy import floor

            # Les formules du module partagent ces noms : une seule convention change, pas les formules.
            portee = tbs.get_variable("ip_net").get_formula(str(annee)).__globals__
            for nom in ("around", "round_"):
                if nom not in portee:
                    raise RuntimeError(f"{nom} absent du module OpenFisca : contrefactuel impossible.")
                portee[nom] = lambda valeurs: floor(valeurs + 0.5)
        if arrondir_refaction:
            parametres = pont.parametres_ir(tbs, annee)
            jumeaux = [{**s, "domicileFiscal": "Métropole"} for s in scenarios]
            brutes = {
                r["id"]: r["details"]["ir_plaf_qf"]
                for r in evaluer(tbs, builder, jumeaux, annee, ["ir_plaf_qf"])
            }
            # OpenFisca met à zéro les foyers d'un lot où une variable n'est donnée que pour certains : la
            # donner pour tous, sans la changer en métropole.
            for s in scenarios:
                brute = brutes[s["id"]]
                refaction = 0.0
                if s["domicileFiscal"] in REFACTIONS:
                    taux, plafond = (parametres[cle] for cle in REFACTIONS[s["domicileFiscal"]])
                    refaction = refaction_arrondie(brute, taux, plafond)
                cotisations[s["id"]] = max(0.0, brute - refaction)
        yield from evaluer(tbs, builder, scenarios, annee, variables)

    pont.situation = situation_modifiee
    pont.evaluer_ir_lots = evaluer_modifie


def main(argv):
    if len(argv) != 2 or argv[1] not in VARIANTES:
        json.dump({"status": "error", "code": "invalid_input", "message": "Variante inconnue."}, sys.stdout)
        sys.exit(2)
    spec = importlib.util.spec_from_file_location("pont_c08", PONT)
    pont = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pont)
    installer(pont, *VARIANTES[argv[1]])
    pont.main(argv[:1])


if __name__ == "__main__":
    main(sys.argv)
