const { test, expect, _electron: electron } = require('@playwright/test')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')

const projectRoot = path.resolve(__dirname, '../..')

function seedStudy(profile) {
  // Use Electron's SQLite ABI and real migrations, without downloads or an
  // installed user profile. The smoke test then exercises the real app and IPC.
  execFileSync(
    require('electron'),
    [
      '-e',
      `;(async () => {
        const { migrateStudyConnection } = await import('./src/main/database/migrate-study.js')
        const Database = require('better-sqlite3')
        const fs = require('node:fs'), path = require('node:path')
        const dir = path.join(${JSON.stringify(profile)}, 'biowatch-data', 'studies', 'views-smoke')
        fs.mkdirSync(dir, { recursive: true })
        const db = new Database(path.join(dir, 'study.db'))
        try {
          migrateStudyConnection(db)
          db.exec(\`
            INSERT INTO metadata (id, name, title, created, importerName, sequenceGap)
              VALUES ('views-smoke', 'Views smoke', 'Views smoke', '2024-01-01T00:00:00Z', 'camtrap/datapackage', 0);
            INSERT INTO deployments (deploymentID, latitude, longitude, deploymentStart, deploymentEnd)
              VALUES ('deployment', 48, 2, '2024-06-01T00:00:00Z', '2024-07-01T00:00:00Z');
            INSERT INTO media (mediaID, deploymentID, sourceTimestamp, filePath)
              VALUES ('fox', 'deployment', '2024-06-10T12:00:00Z', '/synthetic-fox.jpg');
            INSERT INTO observations (observationID, mediaID, deploymentID, scientificName, observationType, count)
              VALUES ('observation', 'fox', 'deployment', 'Vulpes vulpes', 'animal', 1);
          \`)
        } finally {
          db.close()
        }
      })().catch((error) => { console.error(error); process.exitCode = 1 })`
    ],
    { cwd: projectRoot, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' }
  )
}

test('creating an Explore view adds it to the sidebar and displays study species', async () => {
  const profile = mkdtempSync(path.join(tmpdir(), 'biowatch-views-smoke-'))
  let app
  try {
    seedStudy(profile)
    app = await electron.launch({
      args: [
        path.join(projectRoot, 'out/main/index.js'),
        `--user-data-dir=${profile}`,
        ...(process.env.CI ? ['--no-sandbox'] : [])
      ],
      env: { ...process.env, NODE_ENV: 'test' }
    })
    const window = await app.firstWindow()
    await window.route(/^https?:\/\//, (route) => route.abort())
    const browserWindow = await app.browserWindow(window)
    await browserWindow.evaluate((win) => win.setContentSize(1280, 800))
    await browserWindow.dispose()
    await window.setViewportSize({ width: 1280, height: 800 })

    await expect(window.getByTestId('study-item-views-smoke')).toBeVisible({ timeout: 30000 })
    await window.getByTestId('study-item-views-smoke').click()
    const navigation = window.getByRole('navigation', { name: 'Study navigation' })
    await navigation.getByRole('link', { name: 'Explore', exact: true }).click()
    await window.getByRole('button', { name: 'Save view', exact: true }).click()

    // Keep the automatically generated name when the optional naming dialog opens.
    const namingDialog = window.getByRole('dialog', { name: 'Rename view' })
    await namingDialog.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect(namingDialog).not.toBeVisible()

    const savedView = navigation
      .getByRole('list', { name: 'Saved Explore views' })
      .getByRole('link', { name: 'View 1', exact: true })
    await expect(savedView).toBeVisible()
    await expect(savedView).toHaveAttribute('aria-current', 'page')
    await expect(window.getByText('Vulpes vulpes', { exact: true }).first()).toBeVisible()
  } finally {
    await app?.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
