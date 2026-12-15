import { create } from 'zustand'

/** Tema de la interfaz: noche (oscuro) o día (claro, con un toque pastel). Las hojas no cambian. */
export type Theme = 'night' | 'day'

const STORAGE = 'huella.theme'

const initial: Theme = localStorage.getItem(STORAGE) === 'day' ? 'day' : 'night'

export const useTheme = create<{ theme: Theme }>(() => ({ theme: initial }))

const apply = (theme: Theme) => {
  document.documentElement.dataset.theme = theme
  localStorage.setItem(STORAGE, theme)
}

// Se aplica al importar, antes del primer render, para no ver un parpadeo del otro tema.
apply(initial)
useTheme.subscribe((s) => apply(s.theme))

export const toggleTheme = () => useTheme.setState((s) => ({ theme: s.theme === 'day' ? 'night' : 'day' }))
