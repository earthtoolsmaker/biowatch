import { Map as MapIcon, Images, Columns2 } from 'lucide-react'
import SegmentedControl from './SegmentedControl'

const MODE_META = {
  map: {
    label: 'Map',
    icon: MapIcon,
    description: 'Species distribution across camera-trap locations.'
  },
  gallery: {
    label: 'Gallery',
    icon: Images,
    description: 'Browse the captured media as a sequence grid.'
  },
  both: {
    label: 'Both',
    icon: Columns2,
    description: 'Show the map and gallery side by side.'
  }
}

export default function ViewModeToggle({ value, modes, onChange, meta = MODE_META }) {
  return (
    <SegmentedControl
      label="View"
      value={value}
      onChange={onChange}
      options={modes.map((mode) => ({ value: mode, ...meta[mode] }))}
    />
  )
}
