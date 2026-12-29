#!/usr/bin/env python3
"""Tests unitaires et d'intégrité des dossiers d'anomalies (`python3 -I -m unittest`).

Vérifie :
- le schéma commun de chaque `dossier.yaml` (et l'absence du champ interdit `verdict`) ;
- le rejet mécanique en cas de citation modifiée, d'empreinte modifiée ou de conclusion invalide ;
- les 5 fonctions indépendantes de contrôle sur XML synthétiques ;
- le rejeu en flux sur les archives officielles DILA locales si elles sont présentes.
"""

from __future__ import annotations

import copy
import hashlib
import os
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import checks  # noqa: E402
import dila_reader  # noqa: E402
import schema  # noqa: E402
import verifier_tous  # noqa: E402


def _make_article(
    lid: str,
    num: str,
    etat: str,
    debut: str,
    fin: str,
    body_html: str,
    *,
    text_id: str = "LEGITEXT000006073189",
    versions: list[tuple[str, str, str, str, str]] | None = None,
    liens: list[tuple[str, str, str]] | None = None,
) -> dila_reader.LegiArticle:
    vers_xml = "".join(
        f'<VERSION etat="{ve}"><LIEN_ART debut="{vd}" etat="{ve}" fin="{vf}" id="{vid}" num="{vn}" origine="LEGI"/></VERSION>'
        for vid, vn, ve, vd, vf in (versions or [(lid, num, etat, debut, fin)])
    )
    liens_xml = "".join(
        f'<LIEN cidtexte="{text_id}" id="{target}" naturetexte="CODE" num="{num}" sens="source" typelien="{tl}">lien</LIEN>'
        for tl, target, _ in (liens or [])
    )
    xml = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f"<ARTICLE><META><META_COMMUN><ID>{lid}</ID><NATURE>Article</NATURE></META_COMMUN>"
        f"<META_SPEC><META_ARTICLE><NUM>{num}</NUM><ETAT>{etat}</ETAT>"
        f"<DATE_DEBUT>{debut}</DATE_DEBUT><DATE_FIN>{fin}</DATE_FIN><TYPE>AUTONOME</TYPE>"
        f"</META_ARTICLE></META_SPEC></META>"
        f'<CONTEXTE><TEXTE cid="{text_id}"><TITRE_TXT id_txt="{text_id}">Code</TITRE_TXT></TEXTE></CONTEXTE>'
        f"<VERSIONS>{vers_xml}</VERSIONS><NOTA><CONTENU/></NOTA>"
        f"<BLOC_TEXTUEL><CONTENU>{body_html}</CONTENU></BLOC_TEXTUEL>"
        f"<LIENS>{liens_xml}</LIENS></ARTICLE>"
    ).encode("utf-8")
    return dila_reader.parse_article_xml(xml, "test.tar.gz", "a" * 64, f"legi/test/{lid}.xml")


def _src_entry(art: dila_reader.LegiArticle, code: str = "CSS", role: str | None = None) -> dict:
    d = {
        "legiarti": art.id,
        "code": code,
        "num": art.num,
        "etat": art.etat,
        "date_debut": art.date_debut,
        "date_fin": art.date_fin,
        "archive": art.archive,
        "archive_sha256": art.archive_sha256,
        "member_path": art.member_path,
        "xml_sha256": art.xml_sha256,
        "text_sha256": art.content_text_sha256,
        "url": f"https://www.legifrance.gouv.fr/codes/article_lc/{art.id}",
    }
    if role:
        d["role"] = role
    return d


def _cit_entry(art: dila_reader.LegiArticle, role: str, extrait: str) -> dict:
    return {
        "legiarti": art.id,
        "role": role,
        "extrait": extrait,
        "extrait_sha256": hashlib.sha256(extrait.encode("utf-8")).hexdigest(),
    }


def _base_dossier(fid: str, ftype: str, verification: str, sources: list[dict], citations: list[dict]) -> dict:
    return {
        "schema": schema.SCHEMA_ID,
        "id": fid,
        "type": ftype,
        "verification": verification,
        "detecteur": "test@1.0.0",
        "famille_agent": "google",
        "modele_agent": "gemini-helium",
        "date_examen": "2026-12-29",
        "sources_officielles": sources,
        "citations_exactes": citations,
        "dates_effet": {"projection": "2026-12-28"},
        "faits_du_cas": ["Fait synthétique de test."],
        "rejeu_detecteur_existant": {
            "commande": "bun packages/sweep/src/cli.ts replay " + fid,
            "code_retour": 0,
            "verdict": "identique",
            "detail": "Test synthétique.",
        },
        "resultat_obtenu": "Résultat obtenu.",
        "resultat_attendu": "Résultat attendu.",
        "source_resultat_attendu": "LEGI XML synthétique.",
        "commande_rejeu": f"python3 -I replications/anomalies/{fid}/rejeu.py",
        "conclusion": "reproduit",
        "motif_conclusion": "Motif synthétique.",
        "distinction_juridique": "Distinction synthétique.",
        "ce_que_cela_change_concretement": "Impact concret synthétique.",
        "claim_publie": "Constat synthétique publié.",
        "preuve_sha256": "0" * 64,
        "objections_essayees": [
            {"hypothese": "Hypothèse A", "verification": "Vérification A", "resultat": "non_retenue"}
        ],
        "limites": ["Test synthétique uniquement."],
    }


class TestSchemaAndIntegrity(unittest.TestCase):
    def test_all_dossiers_match_schema(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        self.assertGreaterEqual(len(paths), 5, "Au moins 5 dossiers attendus.")
        for p in paths:
            data = schema.load_dossier(p)
            errs = schema.validate_dossier(data, expected_dir_name=p.parent.name)
            self.assertEqual(errs, [], f"{p}: {errs}")

    def test_schema_rejects_verdict_and_bad_conclusion(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        data = copy.deepcopy(schema.load_dossier(paths[0]))
        data["verdict"] = "bug_texte"
        data["conclusion"] = "peut-etre"
        errs = schema.validate_dossier(data)
        self.assertTrue(any("verdict" in e for e in errs))
        self.assertTrue(any("conclusion" in e for e in errs))

    def test_schema_rejects_tampered_citation_hash(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        data = copy.deepcopy(schema.load_dossier(paths[0]))
        data["citations_exactes"][0]["extrait"] += " (modifié)"
        errs = schema.validate_dossier(data)
        self.assertTrue(any("extrait_sha256" in e for e in errs))

    def test_checker_rejects_tampered_xml_hash_and_missing_quote(self) -> None:
        art = _make_article(
            "LEGIARTI000000000001",
            "L412-5",
            "VIGUEUR",
            "2016-12-11",
            "2999-01-01",
            "<p>Disposition applicable jusqu'au 31 décembre 2018.</p>",
        )
        d = _base_dossier(
            "F-2026-9999",
            "CADUC",
            "caduc_date",
            [_src_entry(art, "CCONS")],
            [_cit_entry(art, "citant", "jusqu'au 31 décembre 2018")],
        )
        self.assertTrue(checks.check_caduc_date(d, {art.id: art})["ok"])

        d_bad_sha = copy.deepcopy(d)
        d_bad_sha["sources_officielles"][0]["xml_sha256"] = "0" * 64
        res_sha = checks.check_caduc_date(d_bad_sha, {art.id: art})
        self.assertFalse(res_sha["ok"])
        self.assertTrue(any("xml_sha256" in e for e in res_sha["errors"]))

        d_bad_text = copy.deepcopy(d)
        d_bad_text["sources_officielles"][0]["text_sha256"] = "f" * 64
        self.assertFalse(checks.check_caduc_date(d_bad_text, {art.id: art})["ok"])

        d_bad_cit = copy.deepcopy(d)
        fake = "jusqu'au 31 décembre 2019"
        d_bad_cit["citations_exactes"][0] = _cit_entry(art, "citant", fake)
        res_cit = checks.check_caduc_date(d_bad_cit, {art.id: art})
        self.assertFalse(res_cit["ok"])
        self.assertTrue(any("verbatim" in e for e in res_cit["errors"]))


class TestIndependentCheckers(unittest.TestCase):
    def test_numero_reutilise_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000101", "R7123-21", "VIGUEUR", "2008-05-01", "2999-01-01",
            "<p>Calculé sur les déclarations de l'article R. 243-14 du code de la sécurité sociale.</p>",
            text_id="LEGITEXT000006072050",
        )
        old = _make_article(
            "LEGIARTI000000000102", "R243-14", "ABROGE", "1990-12-01", "2016-11-24",
            "<p>Tout employeur adresse chaque année une déclaration nominative des rémunérations.</p>",
        )
        new = _make_article(
            "LEGIARTI000000000103", "R243-14", "VIGUEUR", "2020-01-01", "2999-01-01",
            "<p>Les pénalités sont exclusives de toute autre sanction administrative similaire.</p>",
        )
        d = _base_dossier(
            "F-2026-9901", "REF_MORTE", "numero_reutilise",
            [_src_entry(src, "CT"), _src_entry(old, "CSS"), _src_entry(new, "CSS")],
            [
                _cit_entry(src, "citant", "article R. 243-14 du code de la sécurité sociale"),
                _cit_entry(old, "cible_origine", "déclaration nominative"),
                _cit_entry(new, "cible_actuelle", "pénalités sont exclusives"),
            ],
        )
        d["dates_effet"]["reemploi_numero"] = "2020-01-01"
        res = checks.check_numero_reutilise(d, {src.id: src, old.id: old, new.id: new})
        self.assertTrue(res["ok"], res["errors"])
        self.assertEqual(res["conclusion"], "reproduit")

    def test_subdivision_absente_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000201", "L861-5", "ABROGE_DIFF", "2022-12-25", "2222-02-22",
            "<p>Recours en application du 3° de l'article L. 142-8.</p>",
        )
        prev = _make_article(
            "LEGIARTI000000000202", "L142-8", "MODIFIE", "2019-01-01", "2020-01-01",
            "<p>Le juge connaît :</p><p>1° A ;</p><p>2° B ;</p><p>3° C.</p>",
        )
        curr = _make_article(
            "LEGIARTI000000000203", "L142-8", "VIGUEUR", "2020-01-01", "2999-01-01",
            "<p>Le juge connaît :</p><p>1° A ;</p><p>2° B.</p>",
        )
        d = _base_dossier(
            "F-2026-9902", "NUMEROTATION", "subdivision_absente",
            [_src_entry(src), _src_entry(prev), _src_entry(curr)],
            [
                _cit_entry(src, "citant", "du 3° de l'article L. 142-8"),
                _cit_entry(prev, "cible_anterieure", "3° C."),
                _cit_entry(curr, "cible_actuelle", "2° B."),
            ],
        )
        res = checks.check_subdivision_absente(d, {src.id: src, prev.id: prev, curr.id: curr})
        self.assertTrue(res["ok"], res["errors"])

    def test_subdivision_roman_absente_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000211", "R147-2", "VIGUEUR", "2023-12-31", "2999-01-01",
            "<p>Les dispositions du III et du IV de l'article R. 133-9-1 sont applicables.</p>",
        )
        prev = _make_article(
            "LEGIARTI000000000212", "R133-9-1", "MODIFIE", "2019-03-02", "2019-07-08",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p><p>IV.-D.</p>",
        )
        curr = _make_article(
            "LEGIARTI000000000213", "R133-9-1", "VIGUEUR", "2019-07-08", "2999-01-01",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p>",
        )
        d = _base_dossier(
            "F-2026-9904", "NUMEROTATION", "subdivision_absente",
            [_src_entry(src), _src_entry(prev), _src_entry(curr)],
            [
                _cit_entry(src, "citant", "du IV de l'article R. 133-9-1"),
                _cit_entry(prev, "cible_anterieure", "IV.-D."),
                _cit_entry(curr, "cible_actuelle", "III.-C."),
            ],
        )
        res = checks.check_subdivision_absente(d, {src.id: src, prev.id: prev, curr.id: curr})
        self.assertTrue(res["ok"], res["errors"])
        self.assertEqual(res["details"]["subdivision_citee"], "IV")

    def test_alinea_deplace_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000301", "D161-13-5", "VIGUEUR", "2016-07-01", "2999-01-01",
            "<p>En application du troisième alinéa de l'article L. 161-36-3.</p>",
        )
        v1 = _make_article(
            "LEGIARTI000000000302", "L161-36-3", "MODIFIE", "2016-01-28", "2026-06-27",
            "<p>Premier.</p><p>Deuxième.</p><p>Publication périodique.</p><p>Quatrième.</p>",
        )
        v2 = _make_article(
            "LEGIARTI000000000303", "L161-36-3", "VIGUEUR", "2026-06-27", "2999-01-01",
            "<p>Premier A.</p><p>Premier B.</p><p>Deuxième.</p><p>Publication périodique.</p><p>Quatrième.</p>",
        )
        d = _base_dossier(
            "F-2026-9903", "NUMEROTATION", "alinea_deplace",
            [_src_entry(src), _src_entry(v1, role="cible_chaine"), _src_entry(v2, role="cible_chaine")],
            [
                _cit_entry(src, "citant", "troisième alinéa de l'article L. 161-36-3"),
                _cit_entry(v1, "cible_origine", "Publication périodique."),
                _cit_entry(v2, "cible_actuelle", "Publication périodique."),
            ],
        )
        res = checks.check_alinea_deplace(d, {src.id: src, v1.id: v1, v2.id: v2})
        self.assertTrue(res["ok"], res["errors"])
        self.assertEqual(res["details"]["rang_final"], 4)

    def test_numero_reutilise_rejects_wrong_cited_article_ref(self) -> None:
        # Contre-cas P1 #1734 : le citant mentionne R. 999-9, pas R. 243-14.
        src = _make_article(
            "LEGIARTI000000000101", "R7123-21", "VIGUEUR", "2008-05-01", "2999-01-01",
            "<p>Calculé sur les déclarations de l'article R. 999-9 du code de la sécurité sociale.</p>",
            text_id="LEGITEXT000006072050",
        )
        old = _make_article(
            "LEGIARTI000000000102", "R243-14", "ABROGE", "1990-12-01", "2016-11-24",
            "<p>Tout employeur adresse chaque année une déclaration nominative des rémunérations.</p>",
        )
        new = _make_article(
            "LEGIARTI000000000103", "R243-14", "VIGUEUR", "2020-01-01", "2999-01-01",
            "<p>Les pénalités sont exclusives de toute autre sanction administrative similaire.</p>",
        )
        d = _base_dossier(
            "F-2026-9911", "REF_MORTE", "numero_reutilise",
            [_src_entry(src, "CT"), _src_entry(old, "CSS"), _src_entry(new, "CSS")],
            [
                _cit_entry(src, "citant", "article R. 999-9 du code de la sécurité sociale"),
                _cit_entry(old, "cible_origine", "déclaration nominative"),
                _cit_entry(new, "cible_actuelle", "pénalités sont exclusives"),
            ],
        )
        res = checks.check_numero_reutilise(d, {src.id: src, old.id: old, new.id: new})
        self.assertFalse(res["ok"])
        self.assertTrue(any("ne renvoie pas à" in e for e in res["errors"]), res["errors"])

    def test_alinea_deplace_uses_cited_ordinal_not_hardcoded_3(self) -> None:
        # Contre-cas P1 #1734 : le citant vise le deuxième alinéa, qui n'a pas bougé.
        src = _make_article(
            "LEGIARTI000000000301", "D161-13-5", "VIGUEUR", "2016-07-01", "2999-01-01",
            "<p>En application du deuxième alinéa de l'article L. 161-36-3.</p>",
        )
        v1 = _make_article(
            "LEGIARTI000000000302", "L161-36-3", "MODIFIE", "2016-01-28", "2026-06-27",
            "<p>Premier.</p><p>Deuxième.</p><p>Publication périodique.</p><p>Quatrième.</p>",
        )
        v2 = _make_article(
            "LEGIARTI000000000303", "L161-36-3", "VIGUEUR", "2026-06-27", "2999-01-01",
            "<p>Premier.</p><p>Deuxième.</p><p>Ajout.</p><p>Publication périodique.</p><p>Quatrième.</p>",
        )
        d = _base_dossier(
            "F-2026-9912", "NUMEROTATION", "alinea_deplace",
            [_src_entry(src), _src_entry(v1, role="cible_chaine"), _src_entry(v2, role="cible_chaine")],
            [
                _cit_entry(src, "citant", "deuxième alinéa de l'article L. 161-36-3"),
                _cit_entry(v1, "cible_origine", "Deuxième."),
                _cit_entry(v2, "cible_actuelle", "Deuxième."),
            ],
        )
        res = checks.check_alinea_deplace(d, {src.id: src, v1.id: v1, v2.id: v2})
        self.assertFalse(res["ok"])
        self.assertTrue(any("même rang" in e for e in res["errors"]), res["errors"])

    def test_numero_reutilise_rejects_cross_code_cible_fin(self) -> None:
        # Contre-cas P1 #1736 : cible_fin appartient à un autre code (text_id différent).
        vers = [
            ("LEGIARTI000000000402", "R243-14", "MODIFIE", "1990-12-01", "2016-11-24"),
            ("LEGIARTI000000000403", "R243-14", "MODIFIE", "2016-11-24", "2020-01-01"),
            ("LEGIARTI000000000404", "R243-14", "VIGUEUR", "2020-01-01", "2999-01-01"),
        ]
        src = _make_article(
            "LEGIARTI000000000401", "R7123-21", "VIGUEUR", "2008-05-01", "2999-01-01",
            "<p>Renvoi vers l'article R. 243-14 du code de la sécurité sociale.</p>",
            text_id="LEGITEXT000006072050",
        )
        orig = _make_article(
            "LEGIARTI000000000402", "R243-14", "MODIFIE", "1990-12-01", "2016-11-24",
            "<p>Déclaration annuelle nominative des salaires.</p>",
            versions=vers,
        )
        fake_fin = _make_article(
            "LEGIARTI000000000499", "R243-14", "ABROGE", "1980-01-01", "1985-01-01",
            "<p>Autre article abrogé dans un autre code.</p>",
            text_id="LEGITEXT000099999999",
        )
        curr = _make_article(
            "LEGIARTI000000000404", "R243-14", "VIGUEUR", "2020-01-01", "2999-01-01",
            "<p>Pénalités administratives exclusives de toute sanction.</p>",
            versions=vers,
        )
        d = _base_dossier(
            "F-2026-9913", "REF_MORTE", "numero_reutilise",
            [_src_entry(src, "CT"), _src_entry(orig, "CSS"), _src_entry(fake_fin, "CSS"), _src_entry(curr, "CSS")],
            [
                _cit_entry(src, "citant", "article R. 243-14 du code de la sécurité sociale"),
                _cit_entry(orig, "cible_origine", "Déclaration annuelle"),
                _cit_entry(fake_fin, "cible_fin", "Autre article abrogé"),
                _cit_entry(curr, "cible_actuelle", "Pénalités administratives"),
            ],
        )
        d["dates_effet"]["reemploi_numero"] = "2020-01-01"
        res = checks.check_numero_reutilise(d, {src.id: src, orig.id: orig, fake_fin.id: fake_fin, curr.id: curr})
        self.assertFalse(res["ok"])
        self.assertTrue(any("text_id" in e or "lignée" in e for e in res["errors"]), res["errors"])

    def test_roman_unparsed_colon_marker_abstains(self) -> None:
        # Contre-cas P1 #1736 : "<p>IV : D.</p>" ne doit pas être lu comme une absence de IV.
        src = _make_article(
            "LEGIARTI000000000211", "R147-2", "VIGUEUR", "2023-12-31", "2999-01-01",
            "<p>Les dispositions du III et du IV de l'article R. 133-9-1 sont applicables.</p>",
        )
        prev = _make_article(
            "LEGIARTI000000000212", "R133-9-1", "MODIFIE", "2019-03-02", "2019-07-08",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p><p>IV.-D.</p>",
        )
        curr = _make_article(
            "LEGIARTI000000000213", "R133-9-1", "VIGUEUR", "2019-07-08", "2999-01-01",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p><p>IV : D.</p>",
        )
        d = _base_dossier(
            "F-2026-9914", "NUMEROTATION", "subdivision_absente",
            [_src_entry(src), _src_entry(prev), _src_entry(curr)],
            [
                _cit_entry(src, "citant", "du IV de l'article R. 133-9-1"),
                _cit_entry(prev, "cible_anterieure", "IV.-D."),
                _cit_entry(curr, "cible_actuelle", "III.-C."),
            ],
        )
        res = checks.check_subdivision_absente(d, {src.id: src, prev.id: prev, curr.id: curr})
        self.assertFalse(res["ok"])
        self.assertTrue(any("présente" in e for e in res["errors"]), res["errors"])

    def test_roman_unparsed_bare_marker_abstains(self) -> None:
        # Un marqueur romain plausible sans séparateur standard doit déclencher l'abstention.
        src = _make_article(
            "LEGIARTI000000000221", "R147-2", "VIGUEUR", "2023-12-31", "2999-01-01",
            "<p>Les dispositions du III et du IV de l'article R. 133-9-1 sont applicables.</p>",
        )
        prev = _make_article(
            "LEGIARTI000000000222", "R133-9-1", "MODIFIE", "2019-03-02", "2019-07-08",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p><p>IV.-D.</p>",
        )
        curr = _make_article(
            "LEGIARTI000000000223", "R133-9-1", "VIGUEUR", "2019-07-08", "2999-01-01",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p><p>IV Dispositions diverses.</p>",
        )
        d = _base_dossier(
            "F-2026-9916", "NUMEROTATION", "subdivision_absente",
            [_src_entry(src), _src_entry(prev), _src_entry(curr)],
            [
                _cit_entry(src, "citant", "du IV de l'article R. 133-9-1"),
                _cit_entry(prev, "cible_anterieure", "IV.-D."),
                _cit_entry(curr, "cible_actuelle", "III.-C."),
            ],
        )
        res = checks.check_subdivision_absente(d, {src.id: src, prev.id: prev, curr.id: curr})
        self.assertFalse(res["ok"])
        self.assertTrue(any("non classés" in e for e in res["errors"]), res["errors"])

    def test_old_wrong_reemploi_dates_4839_4846_4847_rejected(self) -> None:
        # Régression Point A : les anciennes dates de réemploi (2026-07-23, 2023-12-28, 2016-10-22)
        # et anciennes durées de vacance (6788, 2552, 12042) doivent échouer.
        cases = [
            ("F-2026-4839", "2026-07-23", "vacance de 6788 jours", "2020-12-16"),
            ("F-2026-4846", "2023-12-28", "vacance de 2552 jours", "2018-01-01"),
            ("F-2026-4847", "2016-10-22", "vacance de 12042 jours", "2011-05-19"),
        ]
        for fid, wrong_date, wrong_gap, expected_date in cases:
            p = HERE / fid / "dossier.yaml"
            if not p.is_file():
                continue
            data = schema.load_dossier(p)
            self.assertEqual(data["dates_effet"]["reemploi_numero"], expected_date, fid)
            # Construire un jeu minimal de LegiArticle synthétiques reflétant les dates de version du dossier.
            arts = {}
            vers = [
                (
                    s["legiarti"],
                    s["num"],
                    s["etat"],
                    s["date_debut"],
                    s["date_fin"],
                )
                for s in data["sources_officielles"]
                if s["code"] == data["sources_officielles"][1]["code"]
            ]
            for s in data["sources_officielles"]:
                quotes = [c["extrait"] for c in data["citations_exactes"] if c["legiarti"] == s["legiarti"]]
                body = "<p>" + " ".join(quotes or ["Texte neutre sans recouvrement."]) + "</p>"
                tid = "LEGITEXT000006072050" if s["code"] == "CT" else "LEGITEXT000006073189"
                art = _make_article(
                    s["legiarti"], s["num"], s["etat"], s["date_debut"], s["date_fin"], body,
                    text_id=tid,
                    versions=vers if s["code"] == data["sources_officielles"][1]["code"] else None,
                )
                arts[art.id] = art
            bad = copy.deepcopy(data)
            for s in bad["sources_officielles"]:
                a = arts[s["legiarti"]]
                s["archive_sha256"] = a.archive_sha256
                s["xml_sha256"] = a.xml_sha256
                s["text_sha256"] = a.content_text_sha256
                s["member_path"] = a.member_path
            bad["dates_effet"]["reemploi_numero"] = wrong_date
            bad["resultat_obtenu"] = f"Ancien texte erroné ({wrong_gap})."
            res = checks.check_numero_reutilise(bad, arts)
            self.assertFalse(res["ok"], f"{fid} devrait échouer sur {wrong_date}")
            self.assertTrue(any(expected_date in e for e in res["errors"]), res["errors"])
            self.assertTrue(any("vacance" in e.lower() for e in res["errors"]), res["errors"])

    def test_numero_reutilise_rejects_late_reemploi_date(self) -> None:
        # Régression Point A (#1738) : si une première version réemployée existe en 2020
        # avant la version actuelle de 2026, déclarer 2026 doit échouer.
        vers = [
            ("LEGIARTI000000000502", "L161-24", "ABROGE", "1985-12-21", "2007-12-22"),
            ("LEGIARTI000000000503", "L161-24", "MODIFIE", "2020-12-16", "2026-07-23"),
            ("LEGIARTI000000000504", "L161-24", "VIGUEUR", "2026-07-23", "2999-01-01"),
        ]
        src = _make_article(
            "LEGIARTI000000000501", "D161-3", "VIGUEUR", "1994-03-22", "2999-01-01",
            "<p>Le délai prévu à l'article L. 161-24 est fixé à douze mois.</p>",
        )
        orig = _make_article(
            "LEGIARTI000000000502", "L161-24", "ABROGE", "1985-12-21", "2007-12-22",
            "<p>Aide aux demandeurs d'emploi créant une entreprise nouvelle.</p>",
            versions=vers,
        )
        first = _make_article(
            "LEGIARTI000000000503", "L161-24", "MODIFIE", "2020-12-16", "2026-07-23",
            "<p>Preuve annuelle d'existence des retraités résidant hors de France.</p>",
            versions=vers,
        )
        curr = _make_article(
            "LEGIARTI000000000504", "L161-24", "VIGUEUR", "2026-07-23", "2999-01-01",
            "<p>Justification annuelle d'existence des pensionnés résidant à l'étranger.</p>",
            versions=vers,
        )
        d = _base_dossier(
            "F-2026-9915", "REF_MORTE", "numero_reutilise",
            [_src_entry(src), _src_entry(orig), _src_entry(first), _src_entry(curr)],
            [
                _cit_entry(src, "citant", "article L. 161-24"),
                _cit_entry(orig, "cible_origine", "demandeurs d'emploi"),
                _cit_entry(curr, "cible_actuelle", "pensionnés résidant"),
            ],
        )
        d["dates_effet"]["reemploi_numero"] = "2026-07-23"
        d["claim_publie"] = "Le même numéro désigne depuis le 2020-12-16 un autre texte."
        res = checks.check_numero_reutilise(d, {src.id: src, orig.id: orig, first.id: first, curr.id: curr})
        self.assertFalse(res["ok"])
        self.assertTrue(any("2020-12-16" in e for e in res["errors"]), res["errors"])

    def test_dila_reader_reads_parent_version_etat(self) -> None:
        # Régression Codex #1734 : etat est sur <VERSION>, pas sur <LIEN_ART>.
        fixture = Path(__file__).resolve().parents[2] / "packages" / "ingest" / "src" / "fixtures" / "article.xml"
        art = dila_reader.parse_article_xml(fixture.read_bytes(), "fixture.tar.gz", "b" * 64, "legi/fixture.xml")
        etats = {v.id: v.etat for v in art.versions}
        self.assertEqual(etats["LEGIARTI999990000001"], "MODIFIE")
        self.assertEqual(etats["LEGIARTI999990000002"], "VIGUEUR")

    def test_dila_reader_snapshot_and_integrity_checks(self) -> None:
        # Régression Codex #1734 (global cutoff) et P1 #1734 (sidecar faux sur incrément suppression-only + incrément manquant).
        import io
        import json
        import tarfile
        import tempfile

        def make_targz(path: Path, files: dict[str, bytes]) -> str:
            buf = io.BytesIO()
            with tarfile.open(fileobj=buf, mode="w:gz") as tf:
                for name, data in files.items():
                    ti = tarfile.TarInfo(name)
                    ti.size = len(data)
                    tf.addfile(ti, io.BytesIO(data))
            raw = buf.getvalue()
            path.write_bytes(raw)
            return hashlib.sha256(raw).hexdigest()

        with tempfile.TemporaryDirectory(dir=os.environ.get("TMPDIR")) as td:
            d = Path(td)
            xml_bytes = (
                Path(__file__).resolve().parents[2] / "packages" / "ingest" / "src" / "fixtures" / "article.xml"
            ).read_bytes()
            g_nov = d / "Freemium_legi_global_20261108-140000.tar.gz"
            g_jan = d / "Freemium_legi_global_20270101-140000.tar.gz"
            inc = d / "LEGI_20261215-210000.tar.gz"
            sha_nov = make_targz(g_nov, {"legi/global/LEGIARTI999990000002.xml": xml_bytes})
            make_targz(g_jan, {"legi/global/LEGIARTI999990000002.xml": xml_bytes})
            make_targz(inc, {"20261215-210000/liste_suppression_legi.dat": b"legi/other.xml\n"})

            # Cutoff décembre doit choisir le global de novembre, pas janvier.
            chosen = dila_reader.list_archives(d, up_to_stamp="20261231-235959")
            self.assertEqual([e.path.name for e in chosen], [g_nov.name, inc.name])

            # Sidecar absent sur le stock -> refusé si require_integrity=True.
            with self.assertRaises(ValueError):
                dila_reader.load_articles_from_dila({"LEGIARTI999990000002"}, dila_dir=d, up_to_stamp="20261231-235959")

            # Sidecar valide sur le stock mais faux sur incrément suppression-only -> refusé.
            Path(str(g_nov) + ".sha256").write_text(sha_nov + "\n", encoding="utf-8")
            Path(str(inc) + ".sha256").write_text("0" * 64 + "\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                dila_reader.load_articles_from_dila({"LEGIARTI999990000002"}, dila_dir=d, up_to_stamp="20261231-235959")

            # Incrément épinglé absent -> refusé.
            with self.assertRaises(FileNotFoundError):
                dila_reader.load_articles_from_dila(
                    {"LEGIARTI999990000002"},
                    dila_dir=d,
                    up_to_stamp="20261231-235959",
                    pinned_archives={"LEGI_20261220-210000.tar.gz": "a" * 64},
                )

    def test_replay_dossiers_manifest_and_extensionless_suppression(self) -> None:
        # Régression Dot #1734 (5080992372 & 5080992377) :
        # 1) un incrément absent du répertoire doit échouer via replay_dossiers (manifeste complet) ;
        # 2) une ligne de liste_suppression_legi.dat sans extension .xml doit être détectée.
        import io
        import json
        import tarfile
        import tempfile

        def make_targz(path: Path, files: dict[str, bytes]) -> str:
            buf = io.BytesIO()
            with tarfile.open(fileobj=buf, mode="w:gz") as tf:
                for name, data in files.items():
                    ti = tarfile.TarInfo(name)
                    ti.size = len(data)
                    tf.addfile(ti, io.BytesIO(data))
            raw = buf.getvalue()
            path.write_bytes(raw)
            Path(str(path) + ".sha256").write_text(hashlib.sha256(raw).hexdigest() + "\n", encoding="utf-8")
            return hashlib.sha256(raw).hexdigest()

        caduc_xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            "<ARTICLE><META><META_COMMUN>"
            "<ID>LEGIARTI000000000001</ID><NATURE>Article</NATURE>"
            "</META_COMMUN><META_SPEC><META_ARTICLE>"
            "<NUM>L412-5</NUM><ETAT>VIGUEUR</ETAT>"
            "<DATE_DEBUT>2016-12-11</DATE_DEBUT><DATE_FIN>2999-01-01</DATE_FIN>"
            "</META_ARTICLE></META_SPEC></META>"
            "<BLOC_TEXTUEL><CONTENU><p>Expérimentation applicable jusqu'au 31 décembre 2018.</p></CONTENU></BLOC_TEXTUEL>"
            "<VERSIONS><VERSION etat='VIGUEUR'>"
            "<LIEN_ART id='LEGIARTI000000000001' num='L412-5' debut='2016-12-11' fin='2999-01-01'/>"
            "</VERSION></VERSIONS></ARTICLE>"
        ).encode("utf-8")

        with tempfile.TemporaryDirectory(dir=os.environ.get("TMPDIR")) as td:
            root = Path(td)
            dila_dir = root / "dila"
            dila_dir.mkdir()
            case_dir = root / "F-2026-9999"
            case_dir.mkdir()
            member = "legi/a/LEGIARTI000000000001.xml"
            g_name = "Freemium_legi_global_20261108-140000.tar.gz"
            g_sha = make_targz(dila_dir / g_name, {member: caduc_xml})
            art = dila_reader.parse_article_xml(caduc_xml, g_name, g_sha, member)
            quote = "jusqu'au 31 décembre 2018."
            dossier = {
                "schema": "bugdeloi/anomalie-dossier@1",
                "id": "F-2026-9999",
                "type": "CADUC",
                "verification": "caduc_date",
                "detecteur": "caduc@1.1.0",
                "famille_agent": "google",
                "modele_agent": "gemini-helium",
                "date_examen": "2026-12-29",
                "preuve_sha256": "0" * 64,
                "snapshot_up_to_stamp": "20261227-212704",
                "sources_officielles": [
                    {
                        "legiarti": "LEGIARTI000000000001",
                        "code": "CCONS",
                        "num": "L412-5",
                        "etat": "VIGUEUR",
                        "date_debut": "2016-12-11",
                        "date_fin": "2999-01-01",
                        "archive": g_name,
                        "archive_sha256": g_sha,
                        "member_path": member,
                        "xml_sha256": art.xml_sha256,
                        "text_sha256": art.content_text_sha256,
                        "url": "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000001",
                    }
                ],
                "citations_exactes": [
                    {
                        "legiarti": "LEGIARTI000000000001",
                        "role": "citant",
                        "extrait": quote,
                        "extrait_sha256": dila_reader.sha256_text(quote),
                    }
                ],
                "dates_effet": {"projection": "2026-12-28", "borne_texte": "2018-12-31"},
                "faits_du_cas": ["Fait."],
                "rejeu_detecteur_existant": {
                    "commande": "bun packages/sweep/src/cli.ts replay F-2026-9999",
                    "code_retour": 0,
                    "verdict": "identique",
                    "detail": "ok",
                },
                "resultat_obtenu": "ok",
                "resultat_attendu": "ok",
                "source_resultat_attendu": "LEGI",
                "commande_rejeu": "python3 -I x.py",
                "conclusion": "reproduit",
                "motif_conclusion": "ok",
                "distinction_juridique": "caduc",
                "objections_essayees": [{"hypothese": "h", "verification": "v", "resultat": "non_retenue"}],
                "limites": ["l"],
                "claim_publie": "Au 2026-12-28, l'article L412-5 mentionne la borne 2018-12-31.",
                "ce_que_cela_change_concretement": "test",
            }
            dp = case_dir / "dossier.yaml"
            dp.write_text(json.dumps(dossier, ensure_ascii=False), encoding="utf-8")

            # (a) Manifeste par défaut (contexte-archives.json, 54 archives) refuse un stock de SHA différent.
            with self.assertRaises(ValueError):
                verifier_tous.replay_dossiers([dp], dila_dir=dila_dir)
            # (a bis) Manifeste complet exigeant LEGI_20261108-210452.tar.gz absent -> FileNotFoundError.
            dossier["snapshot_up_to_stamp"] = "20261108-210452"
            dp.write_text(json.dumps(dossier, ensure_ascii=False), encoding="utf-8")
            with self.assertRaises(FileNotFoundError):
                verifier_tous.replay_dossiers(
                    [dp],
                    dila_dir=dila_dir,
                    manifest={g_name: g_sha, "LEGI_20261108-210452.tar.gz": "1" * 64},
                )

            # (a ter) Manifeste absent -> FileNotFoundError (plus de repli silencieux).
            with self.assertRaises(FileNotFoundError):
                verifier_tous.replay_dossiers([dp], dila_dir=dila_dir, manifest_path=dila_dir / "absent.json")
            # (a quater) Coupure postérieure à la borne du manifeste -> ValueError.
            with self.assertRaises(ValueError):
                verifier_tous.load_archive_manifest(
                    up_to_stamp="20270110-210000",
                    global_archive="Freemium_legi_global_20261108-140000.tar.gz",
                )
            # (b) Incrément valide avec suppression DILA sans extension .xml -> article marqué deleted_by, échec du rejeu.
            inc_name = "LEGI_20261108-210452.tar.gz"
            inc_sha = make_targz(
                dila_dir / inc_name,
                {"20261108-210452/liste_suppression_legi.dat": b"legi/a/LEGIARTI000000000001\n"},
            )
            ok, results = verifier_tous.replay_dossiers(
                [dp],
                dila_dir=dila_dir,
                manifest={g_name: g_sha, inc_name: inc_sha},
            )
            self.assertFalse(ok)
            self.assertNotEqual(results[0].get("conclusion"), "reproduit")
            self.assertTrue(any("supprim" in e.lower() for e in results[0]["errors"]), results[0]["errors"])
            # (c) Une archive locale supplémentaire hors manifeste n'est jamais lue (strict_manifest=True).
            extra_name = "LEGI_20261109-212854.tar.gz"
            make_targz(
                dila_dir / extra_name,
                {"20261109-212854/liste_suppression_legi.dat": b"legi/a/LEGIARTI000000000001\n"},
            )
            arts_only_global, scanned_only_global = dila_reader.load_articles_from_dila(
                {"LEGIARTI000000000001"},
                dila_dir=dila_dir,
                pinned_archives={g_name: g_sha},
                strict_manifest=True,
            )
            self.assertEqual([e.path.name for e in scanned_only_global], [g_name])
            self.assertIsNone(arts_only_global["LEGIARTI000000000001"].deleted_by)
            # (d) Coupures mixtes (14h + 21h) refusées ; option --xml-dir supprimée.
            case_b = root / "F-2026-9998"
            case_b.mkdir()
            dossier_b = {**dossier, "id": "F-2026-9998", "snapshot_up_to_stamp": "20261108-140000"}
            dp_b = case_b / "dossier.yaml"
            dp_b.write_text(json.dumps(dossier_b, ensure_ascii=False), encoding="utf-8")
            with self.assertRaises(ValueError):
                verifier_tous.replay_dossiers([dp, dp_b], dila_dir=dila_dir, manifest={g_name: g_sha, inc_name: inc_sha})
            # (e) Régression Dot 5081202615 : dossier sans snapshot_up_to_stamp refusé par schéma et replay_dossiers.
            dossier_no_snap = {k: v for k, v in dossier_b.items() if k != "snapshot_up_to_stamp"}
            self.assertTrue(any("snapshot_up_to_stamp" in e for e in schema.validate_dossier(dossier_no_snap)))
            dossier_no_pin = {k: v for k, v in dossier_b.items() if k != "preuve_sha256"}
            self.assertTrue(any("preuve_sha256" in e for e in schema.validate_dossier(dossier_no_pin)))
            dp_b.write_text(json.dumps(dossier_no_snap, ensure_ascii=False), encoding="utf-8")
            with self.assertRaises(ValueError):
                verifier_tous.replay_dossiers([dp_b], dila_dir=dila_dir, manifest={g_name: g_sha, inc_name: inc_sha})
            with self.assertRaises(ValueError):
                verifier_tous.replay_dossiers([dp, dp_b], dila_dir=dila_dir, manifest={g_name: g_sha, inc_name: inc_sha})
            with self.assertRaises(SystemExit):
                verifier_tous.main(["--xml-dir", str(root)])


@unittest.skipUnless(
    dila_reader.DEFAULT_DILA_DIR.is_dir() and not os.environ.get("BDL_SKIP_DILA_LIVE"),
    "Cache DILA local absent ou BDL_SKIP_DILA_LIVE défini.",
)
class TestLiveDilaReplay(unittest.TestCase):
    def test_live_dila_matches_all_dossiers(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        ok, results = verifier_tous.replay_dossiers(paths)
        msgs = [f"{r['id']}: {r['errors']}" for r in results if not r["ok"]]
        self.assertTrue(ok, "Échecs de rejeu DILA :\n" + "\n".join(msgs))


if __name__ == "__main__":
    unittest.main()
