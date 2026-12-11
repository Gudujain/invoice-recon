import { useEffect, useId, useRef } from 'react'

export default function PaymentDialog({ title, pending, onClose, children }) {
  const titleId = useId()
  const ref = useRef(null)

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog ref={ref} aria-labelledby={titleId}
    className="m-auto max-h-[85vh] w-[min(36rem,92vw)] overflow-y-auto rounded-xl p-5 shadow-xl backdrop:bg-slate-900/40"
    onCancel={(event) => {
      event.preventDefault()
      if (!pending) onClose()
    }}>
    <h2 id={titleId} className="mb-4 text-xl font-semibold">{title}</h2>
    {children}
  </dialog>
}
