import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { registerViewsIPCHandlers } from '../../../src/main/ipc/views.js'
import {
  closeAllDatabases,
  closeStudyDatabase,
  getStudyDatabase
} from '../../../src/main/database/manager.js'
import { getStudyDatabasePath } from '../../../src/main/services/paths.js'
import { setStudyDatabaseStatus } from '../../../src/main/database/study-readiness.js'
import { getMediaForSequencePagination } from '../../../src/main/database/queries/sequences.js'
import { defaultExploreConfiguration } from '../../../src/shared/exploreView.js'

let root, handlers, study, otherStudy
const studyId = 'forest'
const otherStudyId = 'wetlands'

function register() {
  const registered = new Map()
  registerViewsIPCHandlers({
    userDataPath: root,
    ipcMain: {
      handle(channel, handler) {
        assert.equal(registered.has(channel), false, `Duplicate handler: ${channel}`)
        registered.set(channel, handler)
      }
    }
  })
  return registered
}

function invoke(action, id = studyId, ...args) {
  return handlers.get(`views:${action}`)(null, id, ...args)
}

function configuration(overrides = {}) {
  return {
    ...defaultExploreConfiguration(60, true),
    species: ['Vulpes vulpes'],
    ...overrides
  }
}

async function create(overrides = {}, id = studyId) {
  const response = await invoke('create', id, configuration(overrides))
  assert.equal(response.error, undefined)
  return response.data
}

async function list(id = studyId) {
  const response = await invoke('list', id)
  assert.equal(response.error, undefined)
  return response.data
}

function addObservation(sqlite, id, timestamp, species = 'Vulpes vulpes') {
  sqlite
    .prepare(
      'INSERT INTO media (mediaID, deploymentID, sourceTimestamp, filePath) VALUES (?, ?, ?, ?)'
    )
    .run(id, 'deployment', timestamp, `/${id}.jpg`)
  sqlite
    .prepare(
      'INSERT INTO observations (observationID, mediaID, deploymentID, scientificName, observationType, count) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(`observation-${id}`, id, 'deployment', species, 'animal', 1)
}

function studyData(sqlite) {
  return Object.fromEntries(
    ['metadata', 'deployments', 'media', 'observations', 'model_runs', 'model_outputs', 'jobs'].map(
      (table) => [table, sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]
    )
  )
}

async function queryView(view) {
  const { species, dateRange, areaFilter } = view.configuration
  const result = await getMediaForSequencePagination(study.dbPath, {
    species,
    dateRange: dateRange[0] ? { start: dateRange[0], end: dateRange[1] } : {},
    bbox: areaFilter
  })
  return result.media.map((media) => media.mediaID).sort()
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'biowatch-views-'))
  handlers = register()
  for (const id of [studyId, otherStudyId]) {
    const dbPath = getStudyDatabasePath(root, id)
    const manager = await getStudyDatabase(id, dbPath)
    const sqlite = manager.getSqlite()
    sqlite
      .prepare(
        'INSERT INTO metadata (id, name, created, importerName, sequenceGap) VALUES (?, ?, ?, ?, ?)'
      )
      .run(id, id, '2024-01-01T00:00:00.000Z', 'camtrap/datapackage', 1800)
    sqlite.exec(
      "INSERT INTO deployments (deploymentID, latitude, longitude) VALUES ('deployment', 48, 2)"
    )
    addObservation(sqlite, 'original', '2024-06-10T12:00:00Z')
    const fixture = { dbPath, manager, sqlite }
    if (id === studyId) study = fixture
    else otherStudy = fixture
  }
})

afterEach(async () => {
  await closeAllDatabases()
  for (const id of [studyId, otherStudyId]) {
    setStudyDatabaseStatus(getStudyDatabasePath(root, id), { status: 'ready' })
  }
  rmSync(root, { recursive: true, force: true })
})

test('registers the four real IPC handlers and lists an empty study', async () => {
  assert.deepEqual([...handlers.keys()].sort(), [
    'views:create',
    'views:delete',
    'views:list',
    'views:update'
  ])
  assert.deepEqual(await invoke('list'), { data: [] })
})

test('creates View 1 with a stable ID, timestamps and configuration-only JSON', async () => {
  const input = configuration({
    areaFilter: { north: 49, south: 47, east: 3, west: 1 },
    dateRange: ['2024-06-01T00:00:00.000Z', '2024-06-30T23:59:59.000Z'],
    timeFilter: { mode: 'clock', selection: { kind: 'ranges', ranges: [{ start: 22, end: 5 }] } },
    metric: { counting: 'observations', normalization: 'RAI100' },
    mapEncoding: 'heatmap',
    showThumbnailBboxes: true
  })
  const response = await invoke('create', studyId, input)
  assert.deepEqual(Object.keys(response), ['data'])
  const view = response.data
  assert.match(view.id, /^[0-9a-f-]{36}$/)
  assert.equal(view.name, 'View 1')
  assert.equal(view.createdAt, view.updatedAt)
  assert.equal(new Date(view.createdAt).toISOString(), view.createdAt)
  assert.deepEqual(view.configuration, input)
  const stored = study.sqlite.prepare('SELECT * FROM views WHERE id = ?').get(view.id)
  assert.deepEqual(JSON.parse(stored.configuration), input)
  assert.deepEqual(await list(), [view])

  // Neither a caller's input nor a returned object is a mutable saved record.
  input.species.push('Canis lupus')
  view.configuration.metric.counting = 'individuals'
  assert.deepEqual((await list())[0].configuration, JSON.parse(stored.configuration))
})

test('generates View N names without colliding with existing numbered names', async () => {
  const first = await create()
  const second = await create()
  assert.equal(second.name, 'View 2')
  await invoke('update', studyId, first.id, { name: 'Foxes' })
  await invoke('update', studyId, second.id, { name: 'View 7' })
  const third = await create()
  assert.equal(third.name, 'View 8')
  await invoke('update', studyId, third.id, { name: 'My View 99' })
  assert.equal((await create()).name, 'View 8')
})

test('lists views in creation order, not rename/update order, with stable timestamp ties', async () => {
  const first = await create()
  const second = await create()
  const setCreatedAt = study.sqlite.prepare('UPDATE views SET createdAt = ? WHERE id = ?')
  setCreatedAt.run('2000-01-01T00:00:00.000Z', first.id)
  setCreatedAt.run('2001-01-01T00:00:00.000Z', second.id)
  await invoke('update', studyId, first.id, { name: 'Renamed first' })
  assert.deepEqual(
    (await list()).map((view) => view.id),
    [first.id, second.id]
  )
  setCreatedAt.run('2000-01-01T00:00:00.000Z', second.id)
  assert.deepEqual(
    (await list()).map((view) => view.id),
    [first.id, second.id].sort()
  )
})

test('updates only on an explicit save and preserves ID, name and creation time', async () => {
  const view = await create()
  study.sqlite
    .prepare('UPDATE views SET createdAt = ?, updatedAt = ? WHERE id = ?')
    .run('2000-01-01T00:00:00.000Z', '2000-01-01T00:00:00.000Z', view.id)
  const modified = structuredClone(view.configuration)
  modified.sequenceGap = 300
  modified.mapClustering = false
  assert.equal((await list())[0].configuration.sequenceGap, 60)
  const response = await invoke('update', studyId, view.id, { configuration: modified })
  assert.equal(response.error, undefined)
  assert.equal(response.data.id, view.id)
  assert.equal(response.data.name, view.name)
  assert.equal(response.data.createdAt, '2000-01-01T00:00:00.000Z')
  assert.ok(response.data.updatedAt > response.data.createdAt)
  assert.deepEqual(response.data.configuration, modified)
  assert.deepEqual(await list(), [response.data])
})

test('renames and trims a view without changing its configuration', async () => {
  const view = await create()
  const response = await invoke('update', studyId, view.id, { name: '  Renards 🦊  ' })
  assert.equal(response.error, undefined)
  assert.equal(response.data.name, 'Renards 🦊')
  assert.equal(response.data.createdAt, view.createdAt)
  assert.deepEqual(response.data.configuration, view.configuration)
})

test('saving as a new view creates an independent record without updating the original', async () => {
  const original = await create()
  const modified = { ...original.configuration, sequenceGap: 300, viewMode: 'gallery' }
  const { data: copy } = await invoke('create', studyId, modified)
  assert.notEqual(copy.id, original.id)
  assert.equal(copy.name, 'View 2')
  await invoke('update', studyId, copy.id, { name: 'Copy' })
  const views = await list()
  assert.deepEqual(
    views.find((view) => view.id === original.id),
    original
  )
  assert.deepEqual(views.find((view) => view.id === copy.id).configuration, modified)
})

test('deletes only the selected view and reports repeated deletion as not found', async () => {
  const removed = await create()
  const kept = await create()
  assert.deepEqual(await invoke('delete', studyId, removed.id), { data: removed.id })
  assert.deepEqual(await list(), [kept])
  assert.deepEqual(await invoke('delete', studyId, removed.id), { error: 'View not found' })
})

test('isolates listing, numbering, updates and deletion between studies', async () => {
  const forest = await create()
  assert.deepEqual(await list(otherStudyId), [])
  const wetlands = await create({ species: ['Canis lupus'] }, otherStudyId)
  assert.equal(wetlands.name, 'View 1')
  assert.deepEqual(await invoke('update', otherStudyId, forest.id, { name: 'Wrong study' }), {
    error: 'View not found'
  })
  assert.deepEqual(await invoke('delete', otherStudyId, forest.id), { error: 'View not found' })
  await invoke('delete', studyId, forest.id)
  assert.deepEqual(await list(otherStudyId), [wetlands])
})

test('persists saved configurations across connection closure and handler re-registration', async () => {
  const view = await create({ sequenceGap: null, species: ['Absent species'] })
  await closeAllDatabases()
  handlers = register()
  assert.deepEqual(await list(), [view])
})

test('view CRUD never changes study defaults, observations, media or other study data', async () => {
  const before = studyData(study.sqlite)
  const otherBefore = studyData(otherStudy.sqlite)
  const view = await create({ sequenceGap: 5 })
  await invoke('update', studyId, view.id, {
    configuration: configuration({ sequenceGap: null }),
    name: 'Changed'
  })
  await list()
  await invoke('delete', studyId, view.id)
  assert.deepEqual(studyData(study.sqlite), before)
  assert.deepEqual(studyData(otherStudy.sqlite), otherBefore)
})

test('unrestricted saved filters query new imports while explicit dates remain fixed', async () => {
  const unrestricted = await create()
  const fixed = await create({
    dateRange: ['2024-06-01T00:00:00.000Z', '2024-06-30T23:59:59.000Z']
  })
  assert.deepEqual(await queryView(unrestricted), ['original'])
  addObservation(study.sqlite, 'new-import', '2025-01-01T12:00:00Z')
  const saved = await list()
  assert.deepEqual(await queryView(saved.find((view) => view.id === unrestricted.id)), [
    'new-import',
    'original'
  ])
  assert.deepEqual(await queryView(saved.find((view) => view.id === fixed.id)), ['original'])
  assert.deepEqual(
    saved.find((view) => view.id === unrestricted.id),
    unrestricted
  )
  assert.deepEqual(
    saved.find((view) => view.id === fixed.id),
    fixed
  )
})

test('missing saved species return no matches rather than broadening to all species', async () => {
  const view = await create()
  study.sqlite.prepare('UPDATE observations SET scientificName = ?').run('Canis lupus')
  const reopened = (await list())[0]
  assert.deepEqual(reopened.configuration.species, view.configuration.species)
  assert.deepEqual(await queryView(reopened), [])
  assert.equal((await getMediaForSequencePagination(study.dbPath)).media.length, 1)
})

test('round-trips active area-filter bounds and clearing the filter', async () => {
  const areaFilter = { north: 49, south: 47, east: 3, west: 1 }
  const view = await create({ areaFilter })
  assert.deepEqual((await list())[0].configuration.areaFilter, areaFilter)
  await invoke('update', studyId, view.id, { configuration: configuration({ areaFilter: null }) })
  const saved = (await list())[0].configuration
  assert.equal(saved.areaFilter, null)
  assert.equal(Object.hasOwn(saved, 'mapBounds'), false)
})

test('rejects malformed configurations on both create and update without writing', async () => {
  const view = await create()
  for (const input of [
    null,
    {},
    configuration({ version: 2 }),
    configuration({ species: [] }),
    configuration({ sequenceGap: -1 }),
    configuration({ metric: { counting: 'invalid', normalization: 'none' } }),
    configuration({ results: [{ count: 42 }] }),
    configuration({ mapBounds: { north: 49, south: 47, east: 3, west: 1 } })
  ]) {
    for (const action of ['create', 'update']) {
      const response =
        action === 'create'
          ? await invoke(action, studyId, input)
          : await invoke(action, studyId, view.id, { configuration: input })
      assert.equal(
        typeof response.error,
        'string',
        `${action} must reject ${JSON.stringify(input)}`
      )
      assert.equal(Object.hasOwn(response, 'data'), false)
    }
  }
  assert.deepEqual(await list(), [view])
})

test('rejects invalid names, empty patches and immutable/unknown patch fields atomically', async () => {
  const view = await create()
  for (const patch of [
    {},
    { name: undefined },
    { configuration: undefined },
    { name: '' },
    { name: '  ' },
    { name: 'x'.repeat(121) },
    { name: 42 },
    { id: randomUUID() },
    { createdAt: new Date().toISOString() },
    { name: 'Must not change', configuration: { version: 2 } },
    { name: 'Must not change', unexpected: true }
  ]) {
    const response = await invoke('update', studyId, view.id, patch)
    assert.equal(typeof response.error, 'string', JSON.stringify(patch))
  }
  assert.deepEqual(await list(), [view])
})

test('reports malformed and unknown view IDs without changing saved records', async () => {
  const view = await create()
  for (const id of ['', '../forest', null, 42, randomUUID()]) {
    assert.equal(typeof (await invoke('update', studyId, id, { name: 'No' })).error, 'string')
    assert.equal(typeof (await invoke('delete', studyId, id)).error, 'string')
  }
  assert.deepEqual(await list(), [view])
})

test('rejects invalid study IDs and missing studies without creating database files', async () => {
  for (const id of ['', '..', '../forest', 'forest/child', '/absolute', null, 42, 'missing']) {
    for (const [action, args] of [
      ['list', []],
      ['create', [configuration()]],
      ['update', [randomUUID(), { name: 'No' }]],
      ['delete', [randomUUID()]]
    ]) {
      const response = await invoke(action, id, ...args)
      assert.equal(typeof response.error, 'string', `${action}: ${id}`)
      assert.equal(Object.hasOwn(response, 'data'), false)
    }
  }
  assert.equal(existsSync(getStudyDatabasePath(root, 'missing')), false)
  assert.deepEqual(await list(), [])
})

test('blocks every operation while a study is unavailable, including cached connections', async () => {
  const view = await create()
  const before = study.sqlite.prepare('SELECT * FROM views').all()
  setStudyDatabaseStatus(study.dbPath, { status: 'updating', message: 'Study update in progress' })
  for (const [action, args] of [
    ['list', []],
    ['create', [configuration()]],
    ['update', [view.id, { name: 'No' }]],
    ['delete', [view.id]]
  ]) {
    assert.deepEqual(await invoke(action, studyId, ...args), { error: 'Study update in progress' })
  }
  assert.deepEqual(study.sqlite.prepare('SELECT * FROM views').all(), before)
})

test('rejects an outdated database without silently migrating it during normal view access', async () => {
  // Reconstruct the pre-views schema/history on an uncached connection.
  study.sqlite.exec(
    'DROP TABLE views; DELETE FROM __drizzle_migrations WHERE created_at = (SELECT MAX(created_at) FROM __drizzle_migrations)'
  )
  await closeStudyDatabase(studyId)
  const response = await invoke('create', studyId, configuration())
  assert.match(response.error, /needs a database update/)
  // A rejected view operation must not automatically upgrade the database.
  const Database = (await import('better-sqlite3')).default
  const sqlite = new Database(study.dbPath, { readonly: true })
  try {
    assert.equal(
      sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'views'").get(),
      undefined
    )
  } finally {
    sqlite.close()
  }
})
