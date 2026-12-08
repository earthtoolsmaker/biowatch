const { test, expect } = require('./fixtures')

test.describe('Study Management', () => {
  // This test suite requires that at least one study exists.
  // Run demo-import.spec.js first, or ensure studies exist in userData.

  test.beforeEach(async ({ window }) => {
    await window.evaluate(() => {
      window.location.hash = '#/'
    })
    await expect(window.getByTestId('dashboard')).toBeVisible({ timeout: 30000 })

    // Wait for studies to load and verify at least one exists
    const studiesList = window.getByTestId('studies-list')
    await expect(studiesList.getByTestId(/^study-item-/).first()).toBeVisible({ timeout: 10000 })
  })

  test('can search for studies', async ({ window }) => {
    // Type in the search box
    const searchInput = window.getByTestId('search-studies')
    await searchInput.fill('Demo')

    // Wait for search results to filter
    await window.waitForTimeout(300)

    // Verify the search filters the list (Demo should still be visible)
    const studiesList = window.getByTestId('studies-list')
    await expect(studiesList).toContainText('Demo')

    // Clear search for subsequent tests
    await searchInput.clear()
    await window.waitForTimeout(300)
  })

  test('can open delete modal and cancel', async ({ window }) => {
    // Find a project card and right-click to open its context menu.
    const studiesList = window.getByTestId('studies-list')
    const firstStudy = studiesList.getByTestId(/^study-item-/).first()

    // Right-click to open context menu
    await firstStudy.click({ button: 'right' })

    // Wait for context menu to appear
    await expect(window.getByTestId('study-context-menu')).toBeVisible()

    // Click delete
    await window.getByTestId('context-menu-delete').click()

    // Wait for delete modal to appear
    await expect(window.getByTestId('delete-modal')).toBeVisible()

    // Verify the modal requires typing the confirmation phrase
    const confirmBtn = window.getByTestId('delete-confirm-btn')
    await expect(confirmBtn).toBeDisabled()

    // Type partial confirmation (should remain disabled)
    await window.getByTestId('delete-confirm-input').fill('delete')
    await expect(confirmBtn).toBeDisabled()

    // Press Escape to cancel
    await window.keyboard.press('Escape')

    // Modal should close
    await expect(window.getByTestId('delete-modal')).not.toBeVisible()
  })
})
