/**
 * Clavier des onglets (motif APG « Tabs », activation automatique).
 *
 * Action Svelte à poser sur l'élément `role="tablist"` : flèches gauche/droite (et haut/bas),
 * Début et Fin déplacent le focus vers l'onglet voisin et l'activent par un clic natif, ce qui
 * réutilise le gestionnaire `onclick` de chaque bouton. Le balisage garde la responsabilité du
 * `tabindex` itinérant (0 sur l'onglet sélectionné, -1 ailleurs), des `id`, `aria-controls` et
 * `aria-labelledby`.
 */
export function tabKeys(node: HTMLElement) {
  const onKeydown = (event: KeyboardEvent) => {
    const tabs = Array.from(node.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'))
    const current = tabs.indexOf(document.activeElement as HTMLElement)
    if (current === -1) return
    // Les raccourcis du navigateur et des aides techniques (Alt, Ctrl, Méta, Maj) restent intacts.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    let next = current
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = (current + 1) % tabs.length
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (current - 1 + tabs.length) % tabs.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = tabs.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    const target = tabs[next]
    if (!target) return
    target.focus()
    target.click()
  }
  node.addEventListener('keydown', onKeydown)
  return {
    destroy() {
      node.removeEventListener('keydown', onKeydown)
    },
  }
}
