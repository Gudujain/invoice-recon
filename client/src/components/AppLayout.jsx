import { useState } from 'react'
import { Outlet, useMatches } from 'react-router-dom'
import Navbar from './Navbar.jsx'
import Sidebar from './Sidebar.jsx'

export default function AppLayout({ pages }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const title = useMatches().at(-1)?.handle?.title

  return (
    <div className="app-layout">
      <Navbar title={title} menuOpen={menuOpen} onMenuToggle={() => setMenuOpen(!menuOpen)} />
      <Sidebar pages={pages} open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      <main id="main-content" className="main-content">
        <Outlet />
      </main>
    </div>
  )
}
