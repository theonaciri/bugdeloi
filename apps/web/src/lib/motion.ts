/**
 * Utilitaires de mouvement partagés (accueil et pages éditoriales).
 *
 * Règles : le contenu est toujours visible par défaut (rendu serveur = état final) ; une animation
 * ne démarre qu'à l'entrée dans l'écran ; `prefers-reduced-motion` coupe tout déplacement.
 * Aucun attribut `style` n'est écrit dans le HTML (CSP stricte) : les variables CSS passent par le
 * CSSOM (`element.style.setProperty`), autorisé par la politique.
 */

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Appelle `onChange(visible)` quand l'élément entre ou sort de l'écran. */
export function observeVisibility(
  node: Element,
  onChange: (visible: boolean, entry: IntersectionObserverEntry) => void,
  options: IntersectionObserverInit = { threshold: 0.25 },
): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onChange(true, { isIntersecting: true } as IntersectionObserverEntry)
    return () => {}
  }
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) onChange(entry.isIntersecting, entry)
  }, options)
  io.observe(node)
  return () => io.disconnect()
}

const nf = new Intl.NumberFormat('fr-FR')

/**
 * Action Svelte : compte de 0 jusqu'à la valeur affichée quand le nombre entre dans l'écran
 * (une seule fois). Le texte serveur reste la valeur finale : sans JS, rien ne change.
 */
export function countUp(node: HTMLElement, value: number) {
  let target = value
  let raf = 0
  let done = false
  const render = (v: number) => {
    node.textContent = nf.format(Math.round(v))
  }
  const run = () => {
    if (done || prefersReducedMotion() || target <= 0) return
    done = true
    const start = performance.now()
    const duration = Math.min(1600, 600 + Math.log10(target + 1) * 260)
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - (1 - t) ** 4
      render(target * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
      else render(target)
    }
    render(0)
    raf = requestAnimationFrame(tick)
  }
  const stop = observeVisibility(node, (visible) => visible && run(), { threshold: 0.6 })
  return {
    update(next: number) {
      target = next
      if (done) render(next)
    },
    destroy() {
      stop()
      cancelAnimationFrame(raf)
    },
  }
}

/** Action Svelte : pose `data-inview="true"` à la première entrée dans l'écran. */
export function revealOnce(node: HTMLElement, threshold = 0.3) {
  if (prefersReducedMotion()) {
    node.dataset.inview = 'true'
    return {}
  }
  node.dataset.inview = 'false'
  const stop = observeVisibility(
    node,
    (visible) => {
      if (visible) {
        node.dataset.inview = 'true'
        stop()
      }
    },
    { threshold },
  )
  return { destroy: stop }
}
