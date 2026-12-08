import SegmentedControl from './SegmentedControl'

const TIME_MODES = [
  { value: 'solar', label: 'Solar' },
  { value: 'clock', label: 'Clock' }
]

export default function TimeModeToggle({ mode, onChange, size = 'compact' }) {
  return (
    <SegmentedControl
      label="Time basis"
      value={mode}
      onChange={onChange}
      options={TIME_MODES}
      size={size}
    />
  )
}
