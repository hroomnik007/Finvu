import { expect, it } from 'vitest'
import { quickAmounts } from './quickAmounts'

it('offers the monthly need among the round sums, without repeats and never over the goal', () => {
  expect(quickAmounts(1050, 149.6)).toEqual([50, 150, 250])
  expect(quickAmounts(5000, 600)).toEqual([50, 250, 600])
  expect(quickAmounts(3800, 0)).toEqual([20, 50, 100])
  expect(quickAmounts(35.5, 0)).toEqual([20, 35.5])
  expect(quickAmounts(400, 50)).toEqual([50, 250])
})
