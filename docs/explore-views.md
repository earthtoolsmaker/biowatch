# Saved Explore views

Saved views are study-scoped, named configurations—not copies of results or media.
Opening a view queries the study's current data. Unrestricted dates include future
imports; explicit date ranges stay fixed. Species are stored by scientific name,
including names that no longer have matching observations. Missing species must
not be discarded in a way that broadens the query.

## User behavior

- **Save view** creates `View N` and opens its entry beneath Explore in the sidebar.
  Creating a view (including **Save as new**) opens the naming modal automatically,
  with an explanation of what a saved view preserves, instead of a success notification.
- Named views show a **View** dropdown only while modified. **Save** saves
  changes to the selected view; **Save as new** creates another entry.
  **Discard changes** restores its saved configuration. The view name appears only in
  the sidebar.
- Working edits survive navigation during the current app session, without
  updating the saved record. They are discarded on restart unless saved.
- The parent Explore entry has its own ordinary workspace, remembered per study
  across restarts. Opening a named view does not overwrite that workspace.
- Sidebar menus allow rename and delete. Entries use creation order.
- An active area filter saves its geographic bounds. Ordinary map pan and zoom
  are neither saved nor considered modifications.

## Persistence and state ownership

Each `study.db` has a `views` table containing an ID, name, configuration JSON,
creation timestamp, and update timestamp. The JSON has an explicit schema version
and is validated at the IPC boundary. It contains species identities, date/hour/
area filters, analysis settings, map controls, gallery bbox visibility, chart
styles, and layout visibility/proportions. It never contains query results,
counts, media, or an incidental map viewport.

- `src/shared/exploreView.js` defines the configuration schema and initial values.
- `src/main/ipc/views.js` implements study-scoped list/create/update/delete.
- `src/renderer/src/ExploreWorkspace.jsx` owns the active configuration.
- React Query caches named working configurations for the app session. The
  ordinary workspace additionally persists under `exploreWorkspace:<studyId>`
  in localStorage. Neither is the saved-view record.
- Explore's initial sequence gap is copied from the study default, but all
  subsequent edits are local. Media, Overview, study defaults, and exports are
  not changed. The embedded gallery and species hover charts consume Explore's
  settings rather than rereading shared study preferences.
- Data-query cache keys include their actual filter and analysis inputs. Opening
  a workspace refetches results; existing import-completion invalidation also
  refreshes active queries.

Views travel with a copy of the SQLite database. Camtrap DP and image-directory
exports do not include saved view definitions. Study merging does not import
source views into the target study.

This deliberately changes Explore's former shared-filter behavior. Existing
Media preferences remain untouched; the new ordinary Explore workspace starts
independently instead of migrating the old shared localStorage keys.
