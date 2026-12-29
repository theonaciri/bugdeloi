#!/usr/bin/env python3
"""Tests reproductibles du témoin fiscal (`replications/temoin-fiscal/`)."""

from __future__ import annotations

import sys
import unittest
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import temoin  # noqa: E402


class TestTemoinFiscal(unittest.TestCase):
    def test_exact_half_euro_for_repeating_third_44650_couple_2_children(self) -> None:
        # Régression Codex PR #1741 (5080944676) : 44 650 € / 3 parts -> 1083,50 € exact -> 1084 € -> décote 992 € -> 92 €.
        inp = {
            "revenuEuros": 44650,
            "situationFamiliale": "ImpositionCommune",
            "agesEnfants": [10, 8],
            "appreciationVitSeul": False,
            "domicileFiscal": "Métropole",
        }
        exact = temoin.calculer_ir_2025(inp, "sans_arrondi_intermediaire")
        self.assertEqual(exact["parts"], Fraction(3))
        self.assertEqual(exact["bareme"], Fraction(2167, 2))  # exactement 1083.50

        etapes = temoin.calculer_ir_2025(inp, "cgi_1657_etapes")
        self.assertEqual(etapes["bareme"], Fraction(1084))
        self.assertEqual(etapes["decote"], Fraction(992))
        self.assertEqual(etapes["cotisation_arrondie"], Fraction(92))
        self.assertEqual(etapes["recouvrement"], Fraction(92))

    def test_decote_is_capped_at_tax_in_all_modes(self) -> None:
        # Régression Codex PR #1741 (5080944684) : célibataire à 0 € -> decote = 0 (pas 897).
        inp_zero = {
            "revenuEuros": 0,
            "situationFamiliale": "Célibataire",
            "agesEnfants": [],
            "appreciationVitSeul": False,
            "domicileFiscal": "Métropole",
        }
        for mode in (
            "cgi_1657_etapes",
            "cgi_1657_etapes_pair",
            "sans_arrondi_intermediaire",
            "arrondi_centime_par_part",
        ):
            res = temoin.calculer_ir_2025(inp_zero, mode)
            self.assertEqual(res["decote"], Fraction(0), mode)
            self.assertEqual(res["cotisation_arrondie"], Fraction(0), mode)
            self.assertEqual(res["recouvrement"], Fraction(0), mode)

        # Cas intermédiaire : impôt positif mais inférieur à la décote théorique -> decote == apres_ref.
        inp_low = {
            "revenuEuros": 15000,
            "situationFamiliale": "Célibataire",
            "agesEnfants": [],
            "appreciationVitSeul": False,
            "domicileFiscal": "Métropole",
        }
        for mode in ("cgi_1657_etapes", "sans_arrondi_intermediaire", "arrondi_centime_par_part"):
            res = temoin.calculer_ir_2025(inp_low, mode)
            self.assertEqual(res["decote"], res["plafonnement_et_refaction"], mode)
            self.assertEqual(res["cotisation_arrondie"], Fraction(0), mode)

    def test_widow_with_children_uses_cgi_194_and_197_2011_eur_cap(self) -> None:
        # Vérifié face au binaire live dgfip-m-presence (ir-veuf-2-enfants-88736) et LEGIARTI000053542636.
        inp = {
            "revenuEuros": 88736,
            "situationFamiliale": "Veuf",
            "agesEnfants": [10, 8],
            "appreciationVitSeul": False,
            "domicileFiscal": "Métropole",
        }
        res = temoin.calculer_ir_2025(inp, "cgi_1657_etapes")
        self.assertEqual(res["parts"], Fraction(3))
        self.assertEqual(res["bareme"], Fraction(5933))
        self.assertEqual(res["plafonnement_et_refaction"], Fraction(10943))
        self.assertEqual(res["recouvrement"], Fraction(10943))

    def test_reproduces_c010_recorded_divergences(self) -> None:
        c010 = temoin.executer_temoin()["c010_certificats_consignes"]
        self.assertEqual(c010["total_foyers"], 6)
        self.assertEqual(c010["ecarts_fraction_vs_dgfip_m_consigne"], 0)
        self.assertEqual(c010["ecarts_openfisca_recouvrement"], 1)
        self.assertEqual(c010["ecarts_catala_pre283_recouvrement"], 4)

    def test_inventory_is_computed_from_inputs_not_hardcoded(self) -> None:
        # Sans artefact live, les deux scopes live doivent être classés donnee_manquante.
        inv_offline = temoin.executer_temoin()["inventaire"]
        self.assertEqual(inv_offline["par_scope"][0]["nature"], "donnee_manquante")
        self.assertEqual(inv_offline["par_scope"][1]["nature"], "donnee_manquante")

        # Avec un artefact synthétique noyau_live, la nature et les compteurs reflètent exactement l'entrée.
        synth_noyau = {
            "protocol": "mlang-presence-v2",
            "arch": "arm64",
            "binarySha256": "deadbeef",
            "period": 2025,
            "seed": 1,
            "foyers": [
                {
                    "id": "s1",
                    "input": {
                        "revenuEuros": 44650,
                        "situationFamiliale": "ImpositionCommune",
                        "agesEnfants": [10, 8],
                        "appreciationVitSeul": False,
                        "domicileFiscal": "Métropole",
                    },
                    "m": {
                        "parts": 3,
                        "bareme": 1084,
                        "plafonnement_et_refaction": 1084,
                        "decote": 992,
                        "cotisation_arrondie": 92,
                        "recouvrement": 92,
                    },
                },
                {
                    "id": "s2-divergence",
                    "input": {
                        "revenuEuros": 0,
                        "situationFamiliale": "Célibataire",
                        "agesEnfants": [],
                        "appreciationVitSeul": False,
                        "domicileFiscal": "Métropole",
                    },
                    "m": {
                        "parts": 1,
                        "bareme": 0,
                        "plafonnement_et_refaction": 0,
                        "decote": 0,
                        "cotisation_arrondie": 0,
                        "recouvrement": 99,  # fausse divergence volontaire
                    },
                },
            ],
        }
        res = temoin.comparer_noyau_live(synth_noyau)
        self.assertEqual(res["total_foyers"], 2)
        self.assertEqual(res["ecarts_par_mode_vs_dgfip_m"]["cgi_1657_etapes"], 1)
        self.assertEqual(res["ecarts_par_sortie_cgi_1657_etapes"], {"recouvrement": 1})
        inv = temoin.construire_inventaire(res, None, temoin.comparer_c010_consignes())
        self.assertEqual(inv["par_scope"][0]["nature"], "divergence")
        self.assertEqual(inv["par_scope"][0]["mesures"]["ecarts_fraction_etapes_vs_m"], 1)


if __name__ == "__main__":
    unittest.main()
