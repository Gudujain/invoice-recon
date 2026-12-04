const variants = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  error: 'feedback-error',
  info: '',
}

export default function Alert({ type = 'info', children }) {
  if (!children) return null

  return (
    <p role={type === 'error' ? 'alert' : 'status'} className={`feedback ${variants[type]}`}>
      {children}
    </p>
  )
}
