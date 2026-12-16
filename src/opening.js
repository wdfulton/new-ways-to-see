export function playOpening() {
  const cancel = window.__cancelOpening
  if (typeof cancel === 'function') return () => cancel()
  return () => {}
}
