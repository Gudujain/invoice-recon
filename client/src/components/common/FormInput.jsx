import { useId } from 'react'

export default function FormInput({
  label, type = 'text', name, value, onChange, placeholder, error,
  disabled, required, autoComplete,
}) {
  const id = useId()
  const errorId = `${id}-error`

  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <input
        id={id}
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 aria-invalid:border-red-600 disabled:opacity-60"
      />
      {error && <p id={errorId} className="text-sm text-red-800">{error}</p>}
    </div>
  )
}
