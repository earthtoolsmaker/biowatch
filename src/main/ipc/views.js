import { existsSync } from 'fs'
import { randomUUID } from 'crypto'
import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDrizzleDb } from '../database/manager.js'
import { views } from '../database/models.js'
import { assertStudyDatabaseReady } from '../database/study-readiness.js'
import { getStudyDatabasePath } from '../services/paths.js'
import { savedViewConfigurationSchema, viewNameSchema } from '../../shared/exploreView.js'

const studyIdSchema = z
  .string()
  .min(1)
  .regex(/^[a-zA-Z0-9_-]+$/)
const viewIdSchema = z.uuid()

export function registerViewsIPCHandlers({ ipcMain, userDataPath }) {
  const handle = (channel, action) => {
    ipcMain.handle(channel, async (_, studyId, ...args) => {
      try {
        studyIdSchema.parse(studyId)
        const dbPath = getStudyDatabasePath(userDataPath, studyId)
        if (!existsSync(dbPath)) throw new Error('Study database not found')
        assertStudyDatabaseReady(dbPath)
        const db = await getDrizzleDb(studyId, dbPath)
        return { data: action(db, ...args) }
      } catch (error) {
        return { error: error.message }
      }
    })
  }

  handle('views:list', (db) =>
    db.select().from(views).orderBy(asc(views.createdAt), asc(views.id)).all()
  )

  handle('views:create', (db, input) => {
    const configuration = savedViewConfigurationSchema.parse(input)
    return db.transaction((tx) => {
      const existing = tx.select({ name: views.name }).from(views).all()
      const highest = existing.reduce((max, { name }) => {
        const match = /^View (\d+)$/.exec(name)
        return match ? Math.max(max, Number(match[1])) : max
      }, 0)
      const timestamp = new Date().toISOString()
      return tx
        .insert(views)
        .values({
          id: randomUUID(),
          name: `View ${highest + 1}`,
          configuration,
          createdAt: timestamp,
          updatedAt: timestamp
        })
        .returning()
        .get()
    })
  })

  handle('views:update', (db, viewId, input) => {
    viewIdSchema.parse(viewId)
    const patch = z
      .strictObject({
        name: viewNameSchema.optional(),
        configuration: savedViewConfigurationSchema.optional()
      })
      .refine((value) => value.name !== undefined || value.configuration !== undefined)
      .parse(input)
    const updated = db
      .update(views)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(eq(views.id, viewId))
      .returning()
      .get()
    if (!updated) throw new Error('View not found')
    return updated
  })

  handle('views:delete', (db, viewId) => {
    viewIdSchema.parse(viewId)
    const deleted = db.delete(views).where(eq(views.id, viewId)).returning().get()
    if (!deleted) throw new Error('View not found')
    return deleted.id
  })
}
