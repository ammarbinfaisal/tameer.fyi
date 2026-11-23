// Svelte action: adds `.in` when the element enters the viewport.
// `repeat: true` also removes it on exit, so scroll-story text replays both ways.
export function reveal(node, { repeat = false, threshold = 0.15 } = {}) {
  const io = new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting) {
        node.classList.add('in')
        if (!repeat) io.disconnect()
      } else if (repeat) {
        node.classList.remove('in')
      }
    },
    { threshold, rootMargin: '0px 0px -8% 0px' }
  )
  io.observe(node)
  return { destroy: () => io.disconnect() }
}

export const words = (s) => s.split(' ')
