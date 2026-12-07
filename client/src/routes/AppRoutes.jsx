
import { createBrowserRouter, Navigate } from 'react-router-dom'
import AppLayout from '../components/AppLayout.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import ForbiddenPage from '../pages/ForbiddenPage.jsx'
import NotFoundPage from '../pages/NotFoundPage.jsx'
import PlaceholderPage from '../pages/PlaceholderPage.jsx'
import TeamPage from '../pages/TeamPage.jsx'
import LoginPage from '../pages/auth/LoginPage.jsx'
import RegisterPage from '../pages/auth/RegisterPage.jsx'
import SelectTenantPage from '../pages/auth/SelectTenantPage.jsx'
import ProtectedRoute from './ProtectedRoute.jsx'
import RoleRoute from './RoleRoute.jsx'

const pages = [
  { path: '/dashboard', title: 'Dashboard', icon: '▦', group: 'Workspace' },
  { path: '/customers', title: 'Customers', icon: '♙', group: 'Workspace' },
  { path: '/invoices', title: 'Invoices', icon: '▤', group: 'Workspace' },
  { path: '/transactions', title: 'Transactions', icon: '⇄', group: 'Workspace' },
  { path: '/reconciliation', title: 'Reconciliation', icon: '⊞', group: 'Workspace' },
  { path: '/reports', title: 'Reports', icon: '▥', group: 'Workspace' },
  { path: '/audit-logs', title: 'Audit Logs', icon: '≡', group: 'Administration' },
  { path: '/settings', title: 'Settings', icon: '⚙', group: 'Administration' },
  { path: '/login', title: 'Login', icon: '↪', group: 'Administration' },
]

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/dashboard" replace /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/login', element: <LoginPage /> },

  {
    element: <ProtectedRoute />,
    children: [
      { path: '/select-tenant', element: <SelectTenantPage /> },
      {
        element: <AppLayout pages={pages} />,
        children: [
          ...pages
            .filter(({ path }) =>
              !['/login', '/audit-logs', '/settings'].includes(path)
            )
            .map(({ path, title, icon }) => ({
              path,
              handle: { title },
              element: path === '/dashboard'
                ? <Dashboard />
                : <PlaceholderPage title={title} icon={icon} />,
            })),

          {
            element: <RoleRoute allowedRoles={['owner', 'admin']} />,
            children: [
              {
                path: '/team',
                handle: { title: 'Team' },
                element: <TeamPage />,
              },
              {
                path: '/audit-logs',
                handle: { title: 'Audit Logs' },
                element: <PlaceholderPage title="Audit Logs" icon="≡" />,
              },
              {
                path: '/settings',
                handle: { title: 'Settings' },
                element: <PlaceholderPage title="Settings" icon="⚙" />,
              },
            ],
          },

          {
            path: '/forbidden',
            handle: { title: 'Access denied' },
            element: <ForbiddenPage />,
          },
          {
            path: '*',
            handle: { title: 'Page not found' },
            element: <NotFoundPage />,
          },
        ],
      },
    ],
  },
])
