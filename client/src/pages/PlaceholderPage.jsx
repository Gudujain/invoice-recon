import { Link } from 'react-router-dom'

export default function PlaceholderPage({ title, icon, missing = false }) {
  return (
    <section className="placeholder">
      <span className="service-icon" aria-hidden="true">{icon}</span>
      <h1>{title}</h1>
      <p>{missing ? 'This address doesn’t match a workspace page.' : 'This page is reserved for a future module.'}</p>
      <Link className="button" to="/">Back to dashboard</Link>
    </section>
  )
}
