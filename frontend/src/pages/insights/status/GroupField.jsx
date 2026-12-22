import SelectField from '../../../components/insights-kit/SelectField'

/** "By province" and so on, in a card's title row. Hidden when there is only
 * one way to group. */
export default function GroupField({ options, value, onChange }) {
  if (options.length < 2) return null
  return <SelectField label="Group by" options={options} value={value} onChange={onChange} />
}
