export default function Navbar({ title, menuOpen, onMenuToggle }) {
  return (
    <header className="navbar">
      <button
        type="button"
        className="button menu-toggle"
        aria-controls="sidebar"
        aria-expanded={menuOpen}
        onClick={onMenuToggle}
      >
        {menuOpen ? 'Close menu' : 'Menu'}
      </button>
      <div className="breadcrumb">
        <span>Workspace</span>
        <span aria-hidden="true">/</span>
        <strong>{title}</strong>
      </div>
    </header>
  )
}
