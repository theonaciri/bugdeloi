"""Tests du mutateur commun. Sans Catala : `python3 replications/n4/test_commun.py`."""
import os
import sys
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun  # noqa: E402


def encadre(code, connecteur=' et ', rang=0):
    """Écriture encadrée obtenue en changeant le connecteur de rang donné."""
    debut = -1
    for _ in range(rang + 1):
        debut = code.index(connecteur, debut + 1)
    mot = connecteur.strip()
    resultat = commun.encadrer(code, debut + 1, debut + 1 + len(mot), 'ou' if mot == 'et' else 'et')
    return resultat and resultat[1]


class EncadrementTest(unittest.TestCase):
    def test_une_chaine_garde_ses_autres_termes(self):
        self.assertEqual(encadre('définition x égal à a et b et c'), 'définition x égal à (a ou b) et c')
        self.assertEqual(encadre('définition x égal à a et b et c', rang=1), 'définition x égal à a et (b ou c)')

    def test_une_comparaison_reste_entiere(self):
        self.assertEqual(encadre('définition x égal à a >= 5 et non b et c'),
                         'définition x égal à (a >= 5 ou non b) et c')

    def test_un_groupe_parenthese_est_un_operande(self):
        self.assertEqual(encadre('définition x égal à (p ou q) et r et s'),
                         'définition x égal à ((p ou q) ou r) et s')
        self.assertEqual(encadre('définition x égal à a et (p ou q) et b'),
                         'définition x égal à (a ou (p ou q)) et b')

    def test_un_operande_ne_sort_pas_de_ses_parentheses(self):
        self.assertEqual(encadre('définition x égal à z ou (a et b et c)'), 'définition x égal à z ou ((a ou b) et c)')

    def test_condition_et_consequence_bornent_l_operande(self):
        self.assertEqual(encadre('définition x sous condition a ou b conséquence égal à vrai', ' ou '),
                         'définition x sous condition (a et b) conséquence égal à vrai')
        self.assertEqual(encadre('définition x égal à si a et b alors c sinon d'),
                         'définition x égal à si (a ou b) alors c sinon d')

    def test_les_operandes_courent_sur_plusieurs_lignes(self):
        self.assertEqual(encadre('  définition x égal à\n    a = 1\n    et b # et note (\n    et c\n'),
                         '    (a = 1\n    ou b) # et note (')

    def test_sans_operande_rien_n_est_produit(self):
        self.assertIsNone(commun.encadrer('et b', 0, 2, 'ou'))
        self.assertIsNone(commun.encadrer('a et', 2, 4, 'ou'))


class CandidatsTest(unittest.TestCase):
    SOURCE = (
        "```catala\ndéclaration champ d'application A:\n  entrée a contenu booléen\n```\n"
        "```catala\nchamp d'application A:\n  assertion date_d_application >= |2020-01-01|\n"
        '  définition x égal à a et b et c\n  définition y égal à n >= 3\n```\n')

    def test_l_ecriture_simple_passe_avant_l_ecriture_encadree(self):
        premier = commun.candidats(self.SOURCE)[0]
        self.assertEqual(premier[0], 'et → ou')
        self.assertEqual([nouveau.strip() for _, nouveau in premier[1:]],
                         ['définition x égal à a ou b et c', 'définition x égal à (a ou b) et c'])

    def test_les_declarations_et_la_date_de_version_ne_sont_pas_mutees(self):
        self.assertEqual([c[0] for c in commun.candidats(self.SOURCE)], ['et → ou', 'et → ou', '>= → >', '3 → 4'])

    def test_chaque_ecriture_remplace_un_texte_unique(self):
        for _, *ecritures in commun.candidats(self.SOURCE):
            for ancien, nouveau in ecritures:
                self.assertEqual(self.SOURCE.count(ancien), 1)
                self.assertNotEqual(ancien, nouveau)


if __name__ == '__main__':
    unittest.main()
