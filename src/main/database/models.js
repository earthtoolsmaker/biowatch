import { sqliteTable, text, real, integer, unique, index } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'

// Persistent job queue for async work (ML inference, OCR, etc.)
export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(), // 'ml-inference', 'ocr', etc.
    topic: text('topic'), // Sub-grouping: 'speciesnet:4.0.2a', 'deepfaune:1.2', etc.
    status: text('status').notNull().default('pending'), // pending, processing, completed, failed, cancelled
    payload: text('payload', { mode: 'json' }).notNull(), // Job-specific data (mediaId, filePath, etc.)
    error: text('error'), // Error message on failure
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('maxAttempts').notNull().default(3),
    createdAt: text('createdAt').notNull(),
    startedAt: text('startedAt'),
    completedAt: text('completedAt')
  },
  (table) => [
    index('idx_jobs_kind_status').on(table.kind, table.status),
    index('idx_jobs_status_createdAt').on(table.status, table.createdAt)
  ]
)

export const deployments = sqliteTable(
  'deployments',
  {
    deploymentID: text('deploymentID').primaryKey(),
    locationID: text('locationID'),
    locationName: text('locationName'),
    deploymentStart: text('deploymentStart'),
    deploymentEnd: text('deploymentEnd'),
    sourceDeploymentStart: text('sourceDeploymentStart'),
    sourceDeploymentEnd: text('sourceDeploymentEnd'),
    cameraTimeZone: text('cameraTimeZone'),
    latitude: real('latitude'),
    longitude: real('longitude'),
    // CamtrapDP fields extracted from EXIF
    cameraModel: text('cameraModel'), // "Make-Model" format per CamtrapDP spec
    cameraID: text('cameraID'), // Camera serial number from EXIF
    coordinateUncertainty: integer('coordinateUncertainty') // GPS horizontal error in meters
  },
  (table) => [index('idx_deployments_locationID').on(table.locationID)]
)

export const media = sqliteTable(
  'media',
  {
    mediaID: text('mediaID').primaryKey(),
    deploymentID: text('deploymentID').references(() => deployments.deploymentID),
    timestamp: text('timestamp'), // Canonical UTC instant; null when the camera zone is unknown
    sourceTimestamp: text('sourceTimestamp'), // Original camera clock value, including any offset
    localTimestamp: text('localTimestamp'), // Camera-local wall time, independent of the viewer
    filePath: text('filePath'),
    fileName: text('fileName'),
    importFolder: text('importFolder'),
    folderName: text('folderName'),
    // Camtrap DP compliant fields
    fileMediatype: text('fileMediatype').default('image/jpeg'), // IANA media type (e.g. 'image/jpeg', 'video/mp4')
    exifData: text('exifData', { mode: 'json' }), // Video/image metadata as JSON
    favorite: integer('favorite', { mode: 'boolean' }).default(false) // User-marked favorite/best capture
  },
  (table) => [
    index('idx_media_deploymentID').on(table.deploymentID),
    index('idx_media_timestamp').on(table.timestamp),
    index('idx_media_filePath').on(table.filePath),
    index('idx_media_folderName').on(table.folderName),
    index('idx_media_deploymentID_timestamp').on(table.deploymentID, table.timestamp)
  ]
)

// Study-scoped Explore configurations, not query results.
export const views = sqliteTable('views', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  configuration: text('configuration', { mode: 'json' }).notNull(),
  createdAt: text('createdAt').notNull(),
  updatedAt: text('updatedAt').notNull()
})

// Study metadata (Camtrap DP aligned)
export const metadata = sqliteTable('metadata', {
  id: text('id').primaryKey(), // Study UUID
  name: text('name'), // Package name/identifier
  title: text('title'), // Human-readable title
  description: text('description'), // Dataset description (Markdown)
  created: text('created').notNull(), // ISO 8601 creation date
  importerName: text('importerName').notNull(), // camtrap/datapackage, wildlife/folder, local/images, etc.
  contributors: text('contributors', { mode: 'json' }), // JSON: [{title, email, role, organization, path}]
  updatedAt: text('updatedAt'), // Last modification
  startDate: text('startDate'), // Temporal start (ISO date)
  endDate: text('endDate'), // Temporal end (ISO date)
  sequenceGap: integer('sequenceGap') // Media grouping threshold in seconds (null = use smart default)
})

// Track model execution sessions
export const modelRuns = sqliteTable(
  'model_runs',
  {
    id: text('id').primaryKey(), // UUID via crypto.randomUUID()
    modelID: text('modelID').notNull(), // 'speciesnet', 'deepfaune'
    modelVersion: text('modelVersion').notNull(), // '4.0.2a', '1.3'
    startedAt: text('startedAt').notNull(), // ISO timestamp
    status: text('status').default('running'), // 'running', 'completed', 'failed'
    importPath: text('importPath'), // Directory path for this run
    options: text('options', { mode: 'json' }) // JSON: {"country": "FR", "geofence": true, ...}
  },
  (table) => [index('idx_model_runs_startedAt').on(table.startedAt)]
)

// Link media to model runs + store raw response
export const modelOutputs = sqliteTable(
  'model_outputs',
  {
    id: text('id').primaryKey(), // UUID via crypto.randomUUID()
    mediaID: text('mediaID')
      .notNull()
      .references(() => media.mediaID, { onDelete: 'cascade' }),
    runID: text('runID')
      .notNull()
      .references(() => modelRuns.id, { onDelete: 'cascade' }),
    rawOutput: text('rawOutput', { mode: 'json' }) // Full JSON model response
  },
  (table) => [
    unique().on(table.mediaID, table.runID),
    index('idx_model_outputs_runID').on(table.runID)
  ]
)

export const observations = sqliteTable(
  'observations',
  {
    observationID: text('observationID').primaryKey(),
    mediaID: text('mediaID').references(() => media.mediaID),
    deploymentID: text('deploymentID').references(() => deployments.deploymentID),
    eventID: text('eventID'),
    eventStart: text('eventStart'),
    eventEnd: text('eventEnd'),
    sourceEventStart: text('sourceEventStart'),
    sourceEventEnd: text('sourceEventEnd'),
    scientificName: text('scientificName'),
    observationType: text('observationType'),
    commonName: text('commonName'),
    classificationProbability: real('classificationProbability'),
    count: integer('count'),
    lifeStage: text('lifeStage'),
    age: text('age'),
    sex: text('sex'),
    behavior: text('behavior', { mode: 'json' }), // JSON array of behavior strings
    // Bounding box fields (Camtrap DP format: top-left corner, normalized 0-1)
    bboxX: real('bboxX'),
    bboxY: real('bboxY'),
    bboxWidth: real('bboxWidth'),
    bboxHeight: real('bboxHeight'),
    // Detection confidence (bbox confidence from model, separate from classification confidence)
    detectionConfidence: real('detectionConfidence'),
    // Model output link (nullable - NULL if manual entry without model)
    modelOutputID: text('modelOutputID').references(() => modelOutputs.id),
    // Camtrap DP classification fields (all nullable)
    classificationMethod: text('classificationMethod'), // 'machine' | 'human'
    classifiedBy: text('classifiedBy'), // 'SpeciesNet 4.0.2a' or 'John Doe'
    classificationTimestamp: text('classificationTimestamp') // ISO 8601 with timezone
  },
  (table) => [
    index('idx_observations_mediaID').on(table.mediaID),
    index('idx_observations_deploymentID').on(table.deploymentID),
    index('idx_observations_scientificName').on(table.scientificName),
    index('idx_observations_eventStart').on(table.eventStart),
    index('idx_observations_scientificName_eventStart').on(table.scientificName, table.eventStart),
    index('idx_observations_mediaID_deploymentID').on(table.mediaID, table.deploymentID),
    // Used by the Vehicle pseudo-species filter in getMediaForSequencePagination
    // and the deployment composition's isVehicle flag — without this, vehicle
    // queries do a full scan of `observations` (3s+ on a 2.7M-row study).
    index('idx_observations_observationType').on(table.observationType),
    // Covering index for the blank-media notExists pattern used by
    // getBlankMediaCountForDeployment, the deployment composition's isDetection
    // flag, and the sequences.js blank arm. The query checks per-media that no observation
    // names a real species AND has no vehicle observation; with this index
    // SQLite can evaluate both predicates from index alone (~5× faster on
    // a 2.7M-row study: 2.3s → 465ms).
    index('idx_observations_blank_cover').on(
      table.mediaID,
      table.scientificName,
      table.observationType
    ),
    // Partial index over rows with drawable bbox geometry. getBestMedia and
    // getBestImagePerSpecies gate their scoring CTE on a "has any usable bbox?"
    // EXISTS probe; without this index that probe is a full table SCAN that, on
    // no-bbox studies (CamTrap DP / GBIF imports), reads every row to confirm
    // absence (~5-8s cold on 2.7-4M-row studies). The partial index is empty on
    // such studies, so the probe becomes an instant index seek (SCAN → SEARCH).
    index('idx_observations_usable_bbox')
      .on(table.bboxWidth)
      .where(sql`${table.bboxWidth} > 0 AND ${table.bboxHeight} > 0`)
  ]
)
