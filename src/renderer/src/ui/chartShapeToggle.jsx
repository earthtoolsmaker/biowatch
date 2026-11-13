import SegmentedControl from './SegmentedControl'

const SHAPES = [
  {
    value: 'polar',
    label: 'Circular',
    description:
      'A 24-hour clock face. Best for reading the daily rhythm at a glance — dawn and dusk peaks, day vs. night activity, and patterns that wrap around midnight.'
  },
  {
    value: 'xy',
    label: 'Line',
    description:
      'A straight 0–24h axis. Best for reading exact hourly values and comparing several species’ curves side by side.'
  }
]

export default function ChartShapeToggle({ value, onChange, size = 'default' }) {
  return (
    <SegmentedControl
      label="Time chart"
      value={value}
      onChange={onChange}
      options={SHAPES}
      size={size}
    />
  )
}
