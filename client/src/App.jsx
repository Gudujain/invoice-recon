import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import AppLayout from './components/AppLayout.jsx'
import Dashboard from './pages/Dashboard.jsx'
import PlaceholderPage from './pages/PlaceholderPage.jsx'
import AppRoutes from "./routes/AppRoutes";

const pages = [
  { path: '/', title: 'Dashboard', icon: '▦', group: 'Workspace' },
  { path: '/customers', title: 'Customers', icon: '♙', group: 'Workspace' },
  { path: '/invoices', title: 'Invoices', icon: '▤', group: 'Workspace' },
  { path: '/transactions', title: 'Transactions', icon: '⇄', group: 'Workspace' },
  { path: '/reconciliation', title: 'Reconciliation', icon: '⊞', group: 'Workspace' },
  { path: '/reports', title: 'Reports', icon: '▥', group: 'Workspace' },
  { path: '/audit-logs', title: 'Audit Logs', icon: '≡', group: 'Administration' },
  { path: '/settings', title: 'Settings', icon: '⚙', group: 'Administration' },
  { path: '/login', title: 'Login', icon: '↪', group: 'Administration' },
]

const router = createBrowserRouter([
  {
    element: <AppLayout pages={pages} />,
    children: [
      ...pages.map(({ path, title, icon }) => ({
        ...(path === '/' ? { index: true } : { path }),
        handle: { title },
        element: path === '/' ? <Dashboard /> : <PlaceholderPage title={title} icon={icon} />,
      })),
      { path: '/dashboard', element: <Navigate to="/" replace /> },
      {
        path: '*',
        handle: { title: 'Page not found' },
        element: <PlaceholderPage title="Page not found" icon="?" missing />,
      },
    ],
  },
])

function App() {
    return <AppRoutes />;
}

/*export default function App() {
  return <RouterProvider router={router} />
}*/


export default App;
