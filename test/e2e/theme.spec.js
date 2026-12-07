const { test, expect } = require('./fixtures')

test.describe('Theme toggle', () => {
  test.beforeEach(async ({ window }) => {
    await window.evaluate(() => {
      window.location.hash = '#/'
    })
    await expect(window.getByTestId('dashboard')).toBeVisible({ timeout: 30000 })
    await window.getByRole('link', { name: 'Settings', exact: true }).click()
    await window.getByRole('link', { name: 'General', exact: true }).click()
    // Reset to a known state — system source — between tests so they don't
    // bleed into each other when the worker-scoped app stays open.
    await window.evaluate(() => window.api.setThemeSource('system'))
  })

  test('selecting Dark adds dark class to html', async ({ window }) => {
    await window.getByTestId('theme-segment-dark').click()
    await expect(window.locator('html')).toHaveClass(/dark/)
  })

  test('selecting Light removes dark class', async ({ window }) => {
    await window.getByTestId('theme-segment-light').click()
    await expect(window.locator('html')).not.toHaveClass(/dark/)
  })

  test('selecting System shows resolved helper text', async ({ window }) => {
    await expect(window.getByTestId('theme-segment-system')).toBeVisible()
    await window.getByTestId('theme-segment-system').click()
    await expect(window.getByTestId('theme-system-helper')).toBeVisible()
  })
})
