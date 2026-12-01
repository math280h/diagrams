import { getViewportForBounds } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { marginPadding } from './fit-padding'

const APP_MARGINS = [0.02, 0.12, 0.14, 1]

function marginPx(size: number, margin: number): `${number}px` {
  return `${Math.floor((size - size / (1 + margin)) * 0.5)}px`
}

describe('marginPadding', () => {
  it('makes the view 1 + margin times as large as the bounds', () => {
    const bounds = { x: 0, y: 0, width: 400, height: 100 }
    expect(getViewportForBounds(bounds, 1000, 1000, 0, 10, marginPadding(1)).zoom).toBe(1.25)
  })

  it('gives the same pixels on each side as the margin formula, for each margin of the app', () => {
    const bounds = { x: -120, y: 40, width: 900, height: 500 }
    for (const margin of APP_MARGINS) {
      for (let width = 100; width <= 4000; width += 0.25) {
        const height = width * 0.62
        const padding = { x: marginPx(width, margin), y: marginPx(height, margin) }
        expect(getViewportForBounds(bounds, width, height, 0, 10, marginPadding(margin))).toEqual(
          getViewportForBounds(bounds, width, height, 0, 10, padding),
        )
      }
    }
  })
})
