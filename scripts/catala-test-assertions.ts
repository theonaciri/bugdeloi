/** Noms des champs d'application `#[test]` dont aucune définition ne contient d'assertion. */
export function testsWithoutAssertion(code: string): string[] {
  const asserted = new Set<string>()
  for (const chunk of code.split(/^(?=[ \t]*(?:champ d'application\s|déclaration\s|#\[))/m)) {
    const name = /^[ \t]*champ d'application\s+([^\s:]+)/.exec(chunk)?.[1]
    if (name && /^\s*assertion\s/m.test(chunk)) asserted.add(name)
  }
  const declared: string[] = []
  // Effacer les commentaires séparément : chaque recherche s'arrête au prochain attribut.
  const uncommented = code.replace(/^[ \t]*#(?!\[test\]).*$/gm, '')
  const header = /^[ \t]*#\[test\]\s*déclaration\s+champ d'application\s+([^\s:]+)\s*:/gm
  for (const match of uncommented.matchAll(header)) {
    if (match[1]) declared.push(match[1])
  }
  return declared.filter((name) => !asserted.has(name))
}
