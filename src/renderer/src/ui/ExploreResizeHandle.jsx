import { useEffect, useRef } from 'react'

/** An invisible resize target in a section gap, or over its edge when collapsed. */
export default function ExploreResizeHandle({
  direction = 'horizontal',
  label,
  onResize,
  className,
  collapsedBefore = false,
  collapsedAfter = false
}) {
  const cleanupRef = useRef(null)

  useEffect(() => () => cleanupRef.current?.(), [])

  const measure = (element) => {
    const vertical =
      direction === 'vertical' ||
      (direction === 'auto' && getComputedStyle(element.parentElement).flexDirection === 'column')
    const dimension = vertical ? 'height' : 'width'
    const available = element.parentElement.getBoundingClientRect()[dimension]
    return {
      vertical,
      before: collapsedBefore
        ? 0
        : collapsedAfter
          ? available
          : (element.previousElementSibling?.getBoundingClientRect()[dimension] ?? 0),
      after: collapsedAfter
        ? 0
        : collapsedBefore
          ? available
          : (element.nextElementSibling?.getBoundingClientRect()[dimension] ?? 0)
    }
  }

  const startDrag = (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    cleanupRef.current?.()
    const element = event.currentTarget
    const sizes = measure(element)
    const start = sizes.vertical ? event.clientY : event.clientX
    const pointerId = event.pointerId
    const root = document.documentElement
    const previousCursor = root.style.cursor
    const previousUserSelect = root.style.userSelect
    root.style.cursor = sizes.vertical ? 'row-resize' : 'col-resize'
    root.style.userSelect = 'none'
    element.setPointerCapture(pointerId)

    const finish = () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', finish)
      element.removeEventListener('pointercancel', finish)
      element.removeEventListener('lostpointercapture', finish)
      window.removeEventListener('blur', finish)
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId)
      root.style.cursor = previousCursor
      root.style.userSelect = previousUserSelect
      cleanupRef.current = null
    }
    const move = (pointerEvent) => {
      if (pointerEvent.pointerId !== pointerId) return
      const delta = (sizes.vertical ? pointerEvent.clientY : pointerEvent.clientX) - start
      // End a collapse or a hand-off to another section without resizing stale bounds.
      if (onResize({ ...sizes, delta }) === false) finish()
    }
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', finish)
    element.addEventListener('pointercancel', finish)
    element.addEventListener('lostpointercapture', finish)
    window.addEventListener('blur', finish)
    cleanupRef.current = finish
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={direction === 'vertical' ? 'horizontal' : 'vertical'}
      className={`shrink-0 touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${className}`}
      onPointerDown={startDrag}
      onKeyDown={(event) => {
        const sizes = measure(event.currentTarget)
        const decrease = sizes.vertical ? 'ArrowUp' : 'ArrowLeft'
        const increase = sizes.vertical ? 'ArrowDown' : 'ArrowRight'
        if (event.key !== decrease && event.key !== increase) return
        event.preventDefault()
        onResize({
          ...sizes,
          delta: (event.key === increase ? 1 : -1) * (event.shiftKey ? 40 : 10)
        })
      }}
    />
  )
}
