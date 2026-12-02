export default function LoadingState({ message }) {
  return (
    <p className="feedback" role="status">
      <span className="spinner" aria-hidden="true" />
      {message}
    </p>
  )
}
