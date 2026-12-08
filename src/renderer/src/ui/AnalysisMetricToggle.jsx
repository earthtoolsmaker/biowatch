import SegmentedControl from './SegmentedControl'
import { SettingsField } from './ViewSettings'
import {
  COUNTING_INDIVIDUALS,
  COUNTING_OBSERVATIONS,
  NORMALIZATION_NONE,
  NORMALIZATION_RAI_100
} from '../../../shared/analysisMetric.js'

const COUNTING_OPTIONS = [
  {
    value: COUNTING_INDIVIDUALS,
    shortLabel: 'Ind.',
    label: 'Individuals',
    displayLabel: 'Ind.',
    description:
      'Maximum detections of the species in one frame per sequence, summed across sequences.'
  },
  {
    value: COUNTING_OBSERVATIONS,
    shortLabel: 'Obs.',
    label: 'Independent observations',
    displayLabel: 'Obs.',
    description:
      'Number of sequences in which the species was observed. Each sequence contributes once.'
  }
]

const NORMALIZATION_OPTIONS = [
  {
    value: NORMALIZATION_NONE,
    shortLabel: 'Count',
    label: 'Counts',
    description: 'Show sequence-adjusted counts without camera-effort normalization.'
  },
  {
    value: NORMALIZATION_RAI_100,
    shortLabel: 'RAI',
    label: 'Relative abundance index',
    displayLabel: 'RAI',
    description:
      'Show the selected counting basis per 100 effective camera-days. Encounter-rate index; not an estimate of population size or density.'
  }
]

function MetricGroup({ label, options, value, onChange, expanded }) {
  return (
    <SegmentedControl
      label={label}
      options={options.map((option) => ({
        ...option,
        ariaLabel: option.label,
        label: expanded ? option.displayLabel || option.label : option.shortLabel
      }))}
      value={value}
      onChange={onChange}
      size={expanded ? 'small' : 'compact'}
    />
  )
}

export default function AnalysisMetricToggle({ value, onChange, stacked = false }) {
  const groups = [
    {
      label: 'Counting basis',
      options: COUNTING_OPTIONS,
      value: value.counting,
      onChange: (counting) => onChange({ ...value, counting })
    },
    {
      label: 'Normalization',
      options: NORMALIZATION_OPTIONS,
      value: value.normalization,
      onChange: (normalization) => onChange({ ...value, normalization })
    }
  ]

  return (
    <div
      role="group"
      className={stacked ? 'w-full space-y-5' : 'inline-flex shrink-0 items-center gap-2'}
      aria-label="Analysis metric"
    >
      {groups.map((group) =>
        stacked ? (
          <SettingsField
            key={group.label}
            label={group.label}
            description={
              <div className="space-y-2">
                {group.options.map((option) => (
                  <p key={option.value}>
                    <span className="font-medium">
                      {option.shortLabel} — {option.label}:
                    </span>{' '}
                    {option.description}
                  </p>
                ))}
              </div>
            }
            inline
          >
            <MetricGroup {...group} expanded />
          </SettingsField>
        ) : (
          <MetricGroup key={group.label} {...group} />
        )
      )}
    </div>
  )
}
