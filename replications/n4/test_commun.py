"""Tests unitaires du cadrage des opérandes du mutateur (`commun.mutants`). Sans Catala : `python3 replications/n4/test_commun.py`."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun  # noqa: E402


class OperandesTest(unittest.TestCase):
    def test_atomes_autour_du_connecteur(self):
        code = 'définition x égal à a et b'
        debut = code.index(' et ')
        self.assertEqual(code[commun._operande_gauche(code, debut + 1):debut], 'a')
        self.assertEqual(code[debut + 4:commun._operande_droite(code, debut + 4)], 'b')

    def test_groupe_gauche_parenthese(self):
        code = 'définition x égal à (p ou q) et r'
        debut = code.index(' et ')
        self.assertEqual(commun._operande_gauche(code, debut), code.index('('))

    def test_groupe_droite_parenthese(self):
        code = 'définition x égal à a et (p ou q)'
        self.assertEqual(commun._operande_droite(code, code.index(' et ') + 4), len(code))

    def test_bord_de_ligne(self):
        self.assertIsNone(commun._operande_droite('a et ', 4))

    def test_encadrement_produit_un_mutant_parenthese(self):
        ligne = 'définition x égal à a et (p ou q) et b'
        m = ligne.index(' et ')
        g = commun._operande_gauche(ligne, m)
        d = commun._operande_droite(ligne, m + 4)
        neuf = ligne[:g] + '(' + ligne[g:m] + ' ou ' + ligne[m + 4:d] + ')' + ligne[d:]
        self.assertEqual(neuf, 'définition x égal à (a ou (p ou q)) et b')


if __name__ == '__main__':
    unittest.main()
