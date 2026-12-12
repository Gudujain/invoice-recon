import { Field } from './ResourceUI.jsx'
import { inputClass } from './resourceForm.js'

export function FilterSelect({ name, label, options }) {
  return <Field label={label}><select className={inputClass} name={name}>
    <option value="">All</option>
    {options.map((option) => {
      const { value, label } = typeof option === 'string' ? { value: option, label: option.replaceAll('_', ' ') } : option
      return <option key={value} value={value}>{label}</option>
    })}
  </select></Field>
}

export function FilterForm({ onApply, onReset, children }) {
  return <form className="space-y-3 rounded-lg border border-slate-200 bg-white p-4" onSubmit={(event) => {
    event.preventDefault()
    onApply(Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => value !== '')))
  }} onReset={onReset}>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Field label="From date (UTC)"><input className={inputClass} type="date" name="from" /></Field>
      <Field label="Through date (UTC)"><input className={inputClass} type="date" name="to" /></Field>
      {children}
    </div>
    <div className="flex flex-wrap gap-2">
      <button className="button" type="submit">Apply filters</button>
      <button className="button" type="reset">Reset filters</button>
    </div>
  </form>
}
