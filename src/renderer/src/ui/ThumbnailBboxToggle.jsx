import { Eye, EyeOff } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import * as Tooltip from '@radix-ui/react-tooltip'
import { useShowThumbnailBboxes } from '../hooks/useShowThumbnailBboxes'
import { useExploreConfiguration, useExploreField } from '../hooks/useExploreConfiguration'
import SegmentedControl from './SegmentedControl'
import { SettingsField, SettingsSection } from './ViewSettings'

/**
 * Toggle for drawing AI-detected bounding boxes on gallery thumbnails. Hidden
 * when the study has no bbox observations. Explore owns a view-local value;
 * Media uses its per-study preference. Both share the same control UI.
 *
 * On IPC failure `studyHasBboxes` falls back to false (toggle hidden) — the
 * safer default than a button that does nothing.
 */
export default function ThumbnailBboxToggle(props) {
  const workspace = useExploreConfiguration()
  return workspace ? (
    <ExploreThumbnailBboxToggle {...props} />
  ) : (
    <StudyThumbnailBboxToggle {...props} />
  )
}

function ExploreThumbnailBboxToggle(props) {
  const [showThumbnailBboxes, setShowThumbnailBboxes] = useExploreField('showThumbnailBboxes')
  return (
    <ThumbnailBboxControl
      {...props}
      showThumbnailBboxes={showThumbnailBboxes}
      setShowThumbnailBboxes={setShowThumbnailBboxes}
    />
  )
}

function StudyThumbnailBboxToggle(props) {
  const { showThumbnailBboxes, setShowThumbnailBboxes } = useShowThumbnailBboxes(props.studyId)
  return (
    <ThumbnailBboxControl
      {...props}
      showThumbnailBboxes={showThumbnailBboxes}
      setShowThumbnailBboxes={setShowThumbnailBboxes}
    />
  )
}

function ThumbnailBboxControl({
  studyId,
  leadingDivider = false,
  settingsSection = false,
  showThumbnailBboxes,
  setShowThumbnailBboxes
}) {
  const { data: studyHasBboxes = false } = useQuery({
    queryKey: ['studyHasAnyBboxes', studyId],
    queryFn: async () => {
      const response = await window.api.studyHasAnyBboxes(studyId)
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled: !!studyId,
    staleTime: Infinity,
    retry: 1,
    throwOnError: false
  })

  if (!studyHasBboxes) return null

  if (settingsSection) {
    return (
      <SettingsSection title="Gallery">
        <SettingsField
          label="Bounding boxes"
          description="Outlines AI-detected animals on each thumbnail."
          inline
        >
          <SegmentedControl
            label="Bounding boxes"
            value={showThumbnailBboxes}
            onChange={setShowThumbnailBboxes}
            size="small"
            options={[
              { value: true, label: 'On' },
              { value: false, label: 'Off' }
            ]}
          />
        </SettingsField>
      </SettingsSection>
    )
  }

  return (
    <>
      {/* Optional leading divider — lives inside the component so it appears
          and disappears together with the toggle (callers can't know whether
          the study has bboxes). */}
      {leadingDivider && <div className="h-5 w-px bg-border" aria-hidden="true" />}
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            onClick={() => setShowThumbnailBboxes((prev) => !prev)}
            className={`w-7 h-7 justify-center rounded-md flex items-center transition-colors ${
              showThumbnailBboxes
                ? 'text-blue-600 bg-blue-50 hover:bg-blue-100 dark:text-blue-400 dark:bg-blue-500/15 dark:hover:bg-blue-500/25'
                : 'text-muted-foreground hover:bg-accent'
            }`}
            aria-label={showThumbnailBboxes ? 'Hide bounding boxes' : 'Show bounding boxes'}
            aria-pressed={showThumbnailBboxes}
          >
            {showThumbnailBboxes ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="bottom"
            sideOffset={8}
            className="z-[10000] max-w-[16rem] px-3 py-2 bg-popover text-popover-foreground text-xs rounded-md border border-border shadow-md"
          >
            <div className="font-medium mb-1">
              {showThumbnailBboxes ? 'Hide bounding boxes' : 'Show bounding boxes'}
            </div>
            <p className="text-muted-foreground leading-snug">
              Outlines AI-detected animals on each thumbnail.
            </p>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </>
  )
}
