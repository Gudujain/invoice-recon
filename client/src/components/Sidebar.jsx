
import { Link, NavLink } from 'react-router-dom'
import useRole from '../hooks/useRole.js'
import { demoMode } from '../constants/demoMode.js'

export default function Sidebar({ pages, open, onNavigate }) {
  const { canManageTeam } = useRole()

  const visiblePages = [
    ...pages.filter(({ path }) => {
      if (path === '/login' || (demoMode && path === '/jobs')) return false

      if (
        ['/audit-logs', '/settings'].includes(path) &&
        !canManageTeam
      ) {
        return false
      }

      return true
    }),
    ...(canManageTeam
      ? [{ path: '/team', title: 'Team', icon: '♙', group: 'Administration' }]
      : []),
  ]

  const groups = [...new Set(visiblePages.map(({ group }) => group))]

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

            {visiblePages
              .filter((page) => page.group === group)
              .map(({ path, title, icon }) => (
                <NavLink key={path} to={path} onClick={onNavigate}>
                  <span className="nav-icon" aria-hidden="true">
                    {icon}
                  </span>
                  {title}
                </NavLink>
              ))}
          </div>
        ))}
      </nav>
    </aside>
  )
}
