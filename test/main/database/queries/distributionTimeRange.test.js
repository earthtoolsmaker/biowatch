import { test } from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { StudyDatabaseManager, closeAllDatabases } from '../../../../src/main/database/manager.js'
import {
  getSequenceAwareSpeciesCountsSQL,
  getSpeciesDistributionByMedia
} from '../../../../src/main/database/queries/species.js'
import { calculateSequenceAwareSpeciesCounts } from '../../../../src/main/services/sequences/speciesCounts.js'

test('distribution filters captures before per-media, event and gap aggregation', async (t) => {
  const db = new Database(':memory:')
  t.mock.method(StudyDatabaseManager.prototype, 'initialize', function () {
    this.sqlite = db
    this.db = drizzle(db)
  })
  t.after(() => closeAllDatabases())
  db.exec(`
    CREATE TABLE media (mediaID TEXT, deploymentID TEXT, timestamp TEXT, localTimestamp TEXT, fileMediatype TEXT);
    CREATE TABLE observations (mediaID TEXT, scientificName TEXT, eventID TEXT, count INTEGER);
  `)
  const rows = [
    ['00:00:00', 'X', 1],
    ['07:59:55', 'A', 9],
    ['08:00:00', 'A', 2],
    ['08:00:05', 'A', 3],
    ['17:59:59', 'B', 1],
    ['18:00:00', 'B', 4],
    ['23:00:00', 'C', 1]
  ]
  for (const [clock, label, count] of rows) {
    const local = '2025-01-01T' + clock
    const utc = new Date(local + '+02:00').toISOString()
    db.prepare("INSERT INTO media VALUES (?, 'D', ?, ?, 'image/jpeg')").run(clock, utc, local)
    db.prepare('INSERT INTO observations VALUES (?, ?, ?, ?)').run(clock, label, label, count)
  }

  const path = ':memory:'
  const counts = (items) => Object.fromEntries(items.map((r) => [r.scientificName, r.count]))
  async function check(timeRange, individuals, observations, grouped) {
    const groupedObservations = Object.fromEntries(Object.keys(grouped).map((key) => [key, 1]))
    const raw = await getSpeciesDistributionByMedia(path, null, false, timeRange)
    for (const gap of [null, 0, 30]) {
      for (const metric of ['individuals', 'observations']) {
        const fast = await getSequenceAwareSpeciesCountsSQL(
          path,
          gap,
          null,
          metric,
          false,
          timeRange
        )
        const expected =
          gap === null
            ? { individuals, observations }
            : { individuals: grouped, observations: groupedObservations }
        if (gap === 30 && metric === 'individuals') assert.equal(fast, null)
        else assert.deepEqual(counts(fast), expected[metric])
        assert.deepEqual(
          counts(calculateSequenceAwareSpeciesCounts(raw, gap, metric)),
          expected[metric]
        )
      }
    }
  }
  const all = [
    { A: 14, B: 5, C: 1, X: 1 },
    { A: 3, B: 2, C: 1, X: 1 },
    { A: 9, B: 4, C: 1, X: 1 }
  ]
  await check(undefined, ...all)
  await check(
    { mode: 'clock', ranges: [{ start: 8, end: 18 }] },
    { A: 5, B: 1 },
    { A: 2, B: 1 },
    { A: 3, B: 1 }
  )
  await check(
    { start: 18, end: 8 },
    { A: 9, B: 4, C: 1, X: 1 },
    { A: 1, B: 1, C: 1, X: 1 },
    { A: 9, B: 4, C: 1, X: 1 }
  )
  await check(
    {
      ranges: [
        { start: 8, end: 9 },
        { start: 22, end: 24 }
      ]
    },
    { A: 5, C: 1 },
    { A: 2, C: 1 },
    { A: 3, C: 1 }
  )
  await check({ start: 10, end: 11 }, {}, {}, {})
  await check({ start: 8, end: 8 }, {}, {}, {})
  await check({ ranges: [] }, ...all)

  // Stub solar hours independently of camera time. No coordinates are needed.
  db.exec(`
    CREATE TABLE deployments (deploymentID TEXT, latitude REAL, longitude REAL);
    INSERT INTO deployments VALUES ('D', NULL, NULL);
  `)
  db.function('solar_hours', { varargs: true }, (timestamp) => Number(timestamp.slice(11, 13)))
  await check({ mode: 'solar', ranges: [{ start: 21, end: 22 }] }, { C: 1 }, { C: 1 }, { C: 1 })
})
