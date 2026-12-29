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

    def test_tampered_c010_certificate_updates_full_inventory_report(self) -> None:
        # Régression Dot #1741 (5080965160) : altérer outputs_a.recouvrement.dgfip_m en mémoire
        # doit modifier le rapport complet et la nature dans l'inventaire (jamais de « 6/6 » en dur).
        import copy

        orig_loader = temoin.charger_certificats_c010
        certs = copy.deepcopy(orig_loader())
        certs[0]["evidence"]["outputs_a"]["recouvrement"]["dgfip_m"] = 999999
        temoin.charger_certificats_c010 = lambda: certs
        try:
            full = temoin.executer_temoin()
        finally:
            temoin.charger_certificats_c010 = orig_loader
        self.assertEqual(full["c010_certificats_consignes"]["ecarts_fraction_vs_dgfip_m_consigne"], 1)
        self.assertEqual(full["inventaire"]["par_scope"][0]["nature"], "donnee_manquante")
        # La ligne openfisca ou catala reste dynamique ; vérifie que le nombre d'écarts suit bien la mutation.
        # Pour détecter directement une altération de la référence M vs Fraction, on passe un artefact noyau_live :
        bad_noyau = {
            "schema": temoin.EXPECTED_NOYAU_SCHEMA,
            "protocol": temoin.EXPECTED_PROTOCOL,
            "arch": "arm64",
            "binarySha256": "deadbeef",
            "period": 2025,
            "totalFoyers": 1,
            "foyers": [
                {
                    "id": "tampered",
                    "input": certs[0]["evidence"]["inputs_a"],
                    "m": {k: certs[0]["evidence"]["outputs_a"][k]["dgfip_m"] for k in temoin.OUTPUT_KEYS},
                }
            ],
        }
        inv = temoin.construire_inventaire(
            temoin.comparer_noyau_live(bad_noyau, expected_binary_sha256="deadbeef"),
            None,
            full["c010_certificats_consignes"],
        )
        self.assertEqual(inv["par_scope"][0]["nature"], "divergence")
        self.assertEqual(inv["par_scope"][0]["mesures"]["ecarts_fraction_etapes_vs_m"], 1)

    def test_separates_historical_v1_determines_indetermines_from_live_v2(self) -> None:
        # Régression Dot #1741 (5080965165) : expose séparément le relevé historique v1
        # (determines vs indetermines) lu depuis replications/ecarts-fiscaux/resultats.json.
        res = temoin.executer_temoin()
        v1 = res["assiette_historique_v1"]
        self.assertIsNotNone(v1)
        self.assertEqual(v1["determines"], {"identique": 988, "arrondi": 3879, "frais": 186})
        self.assertEqual(v1["indetermines"]["foyers"], 5187)
        self.assertIn("historique-v1", v1["protocole"])

    def test_rejects_out_of_scope_inputs(self) -> None:
        # Régression Dot #1741 (5080965172) : aucune entrée hors périmètre n'est calculée silencieusement.
        base = {
            "revenuEuros": 29579,
            "situationFamiliale": "Célibataire",
            "domicileFiscal": "Métropole",
            "agesEnfants": [],
        }
        bad_cases = [
            # Contre-cas exact cité par Dot :
            {
                "revenuEuros": 29579,
                "situationFamiliale": "inconnu",
                "domicileFiscal": "inconnu",
                "agesEnfants": [21],
            },
            {**base, "situationFamiliale": "inconnu"},
            {**base, "domicileFiscal": "inconnu"},
            {**base, "agesEnfants": [21]},
            {**base, "agesEnfants": [18]},
            {**base, "agesEnfants": [10] * 9},
            {**base, "revenuEuros": 17595.49},
            {**base, "revenuEuros": -1},
            {**base, "revenuEuros": True},
            # Célibataire/divorcé avec enfant sans appreciationVitSeul explicite :
            {**base, "agesEnfants": [10]},
            {**base, "situationFamiliale": "Divorcé", "agesEnfants": [10], "appreciationVitSeul": "oui"},
            # Charge non exclusive / clé inconnue (contre-cas Dot 5081114259) :
            {**base, "agesEnfants": [10], "appreciationVitSeul": False, "chargeExclusive": False},
            {**base, "agesEnfants": [10], "appreciationVitSeul": False, "residenceAlternee": True},
            {**base, "domaine": "af"},
        ]
        for bad in bad_cases:
            with self.assertRaises(ValueError, msg=f"Devrait refuser {bad!r}"):
                temoin.calculer_ir_2025(bad)

    def test_closed_artifact_schemas_and_na_separation(self) -> None:
        # Régressions Dot #1741 (5081067491 & 5081067499) :
        # 1) protocole/millésime/empreinte invalides refusés ;
        with self.assertRaises(ValueError):
            temoin.comparer_noyau_live({"protocol": "invalide", "period": 2024, "foyers": []})
        # 2) lot vide (0 foyer) -> donnee_manquante (jamais couvert_et_compare) ;
        empty_noyau = temoin.comparer_noyau_live(
            {
                "schema": temoin.EXPECTED_NOYAU_SCHEMA,
                "protocol": temoin.EXPECTED_PROTOCOL,
                "arch": "arm64",
                "binarySha256": "deadbeef",
                "period": 2025,
                "totalFoyers": 0,
                "foyers": [],
            },
            expected_binary_sha256="deadbeef",
        )
        inv_empty = temoin.construire_inventaire(empty_noyau, None, temoin.comparer_c010_consignes())
        self.assertEqual(inv_empty["par_scope"][0]["nature"], "donnee_manquante")
        self.assertEqual(inv_empty["par_millesime"][0]["nature"], "donnee_manquante")
        # 3) NA sur toutes les sorties M -> indéterminé (0 écart numérique, jamais divergence) ;
        na_noyau = temoin.comparer_noyau_live(
            {
                "schema": temoin.EXPECTED_NOYAU_SCHEMA,
                "protocol": temoin.EXPECTED_PROTOCOL,
                "arch": "arm64",
                "binarySha256": "deadbeef",
                "period": 2025,
                "totalFoyers": 1,
                "foyers": [
                    {
                        "id": "na-only",
                        "input": {
                            "revenuEuros": 0,
                            "situationFamiliale": "Célibataire",
                            "domicileFiscal": "Métropole",
                            "agesEnfants": [],
                        },
                        "m": {k: None for k in temoin.OUTPUT_KEYS},
                    }
                ],
            },
            expected_binary_sha256="deadbeef",
        )
        self.assertEqual(na_noyau["foyers_comparables"], 0)
        self.assertEqual(na_noyau["foyers_indetermines_m"], 1)
        self.assertEqual(na_noyau["ecarts_par_mode_vs_dgfip_m"]["cgi_1657_etapes"], 0)
        # 4) assiette : v999 / sans records / sans catala / contradiction interne Dot 5081226212 refusés.
        m_zero = {k: 0 for k in ("TSNV", "TSNC", "TSN1", "PRNV", "PRNC", "PRN1", "RNG", "ABMAR", "ABVIE", "RNI")}
        cat_zero = {
            "values": [0, 0, 0, 0, 0, 0],
            "salaryUnqualified": False,
            "pensionConflict": False,
            "ageBoundaryUnqualified": False,
            "balance": 0,
            "deficit": 0,
            "exactAttachment": 0,
        }
        for bad_assiette in (
            {
                "mappingVersion": "assiette-ir-2025-v999",
                "mlangPresenceLock": {"binarySha256": "deadbeef"},
                "foyers": 1,
                "stats": {"identique": 1},
            },
            {
                "mappingVersion": "assiette-ir-2025-v4",
                "mlangPresenceLock": {"binarySha256": "deadbeef"},
                "foyers": 1,
                "stats": {"identique": 1},
                "catala": {"ecartsM": 0, "ecartsContrat": 0, "abstentions": 0, "abstentionsImprevues": 0},
            },
            {
                "mappingVersion": "assiette-ir-2025-v4",
                "mlangPresenceLock": {"binarySha256": "deadbeef"},
                "foyers": 1,
                "stats": {"identique": 1},
                "records": [{"id": "foyer-0", "classeM": "identique", "absentesMRequises": []}],
            },
            # Contre-cas exact Dot 5081226212 (compteurs catala faux + rawM.RNI=None non déclaré) :
            {
                "mappingVersion": "assiette-ir-2025-v4",
                "mlangPresenceLock": {"binarySha256": "deadbeef"},
                "foyers": 1,
                "stats": {"identique": 1},
                "catala": {"ecartsM": 5, "ecartsContrat": 7, "abstentions": 0, "abstentionsImprevues": 0},
                "records": [
                    {
                        "id": "foyer-0",
                        "classeM": "identique",
                        "absentesMRequises": [],
                        "rawM": {**m_zero, "RNI": None},
                        "actualM": [0, 0, 0, 0, 0, 0],
                        "catala": cat_zero,
                        "attenduContrat": cat_zero,
                    }
                ],
            },
        ):
            with self.assertRaises(ValueError):
                temoin.resumer_assiette_live(bad_assiette, expected_binary_sha256="deadbeef")

        # 5) assiette valide avec 3/3 indéterminés -> nature 'indéterminé' (pas 'divergence'), et plus de par_arrondi live.
        na_assiette = temoin.resumer_assiette_live(
            {
                "mappingVersion": "assiette-ir-2025-v4",
                "mlangPresenceLock": {"binarySha256": "deadbeef"},
                "foyers": 3,
                "stats": {"indéterminé": 3},
                "catala": {"ecartsM": 0, "ecartsContrat": 0, "abstentions": 0, "abstentionsImprevues": 0},
                "records": [
                    {
                        "id": f"foyer-{i}",
                        "classeM": "indéterminé",
                        "absentesMRequises": ["RNI"],
                        "rawM": {**m_zero, "RNI": None},
                        "actualM": [0, 0, 0, 0, 0, 0],
                        "catala": cat_zero,
                        "attenduContrat": cat_zero,
                    }
                    for i in range(3)
                ],
            },
            expected_binary_sha256="deadbeef",
        )
        inv_na = temoin.construire_inventaire(na_noyau, na_assiette, temoin.comparer_c010_consignes())
        self.assertEqual(inv_na["par_scope"][0]["nature"], "indéterminé")
        self.assertEqual(inv_na["par_scope"][1]["nature"], "indéterminé")
        self.assertNotIn("par_arrondi", inv_na)

    def test_inventory_is_computed_from_inputs_not_hardcoded(self) -> None:
        # Sans artefact live, les deux scopes live doivent être classés donnee_manquante.
        inv_offline = temoin.executer_temoin()["inventaire"]
        self.assertEqual(inv_offline["par_scope"][0]["nature"], "donnee_manquante")
        self.assertEqual(inv_offline["par_scope"][1]["nature"], "donnee_manquante")

        # Avec un artefact synthétique noyau_live, la nature et les compteurs reflètent exactement l'entrée.
        synth_noyau = {
            "schema": temoin.EXPECTED_NOYAU_SCHEMA,
            "protocol": temoin.EXPECTED_PROTOCOL,
            "arch": "arm64",
            "binarySha256": "deadbeef",
            "period": 2025,
            "seed": 1,
            "totalFoyers": 2,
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
        res = temoin.comparer_noyau_live(synth_noyau, expected_binary_sha256="deadbeef")
        self.assertEqual(res["total_foyers"], 2)
        self.assertEqual(res["ecarts_par_mode_vs_dgfip_m"]["cgi_1657_etapes"], 1)
        self.assertEqual(res["ecarts_par_sortie_cgi_1657_etapes"], {"recouvrement": 1})
        inv = temoin.construire_inventaire(res, None, temoin.comparer_c010_consignes())
        self.assertEqual(inv["par_scope"][0]["nature"], "divergence")
        self.assertEqual(inv["par_scope"][0]["mesures"]["ecarts_fraction_etapes_vs_m"], 1)


if __name__ == "__main__":
    unittest.main()
