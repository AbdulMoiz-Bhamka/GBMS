import { useEffect } from 'react'

const revealSelector = ':scope > section, :scope > div, article, .module-item, .grid > *, .space-y-5 > *, .space-y-6 > *'

export default function useScrollReveal(containerRef, dependency = null) {
  useEffect(() => {
    const container = containerRef.current
    if (!container || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const items = [...container.querySelectorAll(revealSelector)]
    if (!items.length) return undefined

    items.forEach((item, index) => {
      item.classList.add('scroll-reveal')
      item.style.setProperty('--scroll-reveal-delay', `${Math.min(index * 55, 330)}ms`)
    })

    if (!('IntersectionObserver' in window)) {
      items.forEach((item) => item.classList.add('is-visible'))
      return () => items.forEach((item) => {
        item.classList.remove('scroll-reveal', 'is-visible')
        item.style.removeProperty('--scroll-reveal-delay')
      })
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        observer.unobserve(entry.target)
      })
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' })

    container.classList.add('scroll-reveal-ready')
    items.forEach((item) => observer.observe(item))

    return () => {
      observer.disconnect()
      container.classList.remove('scroll-reveal-ready')
      items.forEach((item) => {
        item.classList.remove('scroll-reveal', 'is-visible')
        item.style.removeProperty('--scroll-reveal-delay')
      })
    }
  }, [containerRef, dependency])
}
