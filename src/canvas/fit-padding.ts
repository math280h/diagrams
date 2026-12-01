/**
 * Returns the fit padding that makes the view `1 + margin` times as wide or as high as the fitted bounds.
 *
 * @param margin - The free space on the two sides together, as a share of the bounds size.
 */
export function marginPadding(margin: number): `${number}%` {
  return `${(1 - 1 / (1 + margin)) * 0.5 * 100}%`
}
