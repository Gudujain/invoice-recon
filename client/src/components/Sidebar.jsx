import { Link, NavLink } from 'react-router-dom'

export default function Sidebar({ pages, open, onNavigate }) {
  const groups = [...new Set(pages.map(({ group }) => group))]

  return (
    <aside id="sidebar" className="sidebar" data-open={open}>
      <Link className="brand" to="/" onClick={onNavigate}>
        <span className="brand-symbol" aria-hidden="true">▥</span>
        Invoice Recon
      </Link>
      <nav aria-label="Main navigation">
        {groups.map((group) => (
          <div className="nav-group" key={group}>
            <p>{group}</p>
            {pages.filter((page) => page.group === group).map(({ path, title, icon }) => (
              <NavLink key={path} to={path} onClick={onNavigate}>
                <span className="nav-icon" aria-hidden="true">{icon}</span>
                {title}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  )
}
