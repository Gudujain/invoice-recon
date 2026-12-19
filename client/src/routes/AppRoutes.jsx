
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { demoMode } from '../constants/demoMode.js'
import AppLayout from '../components/AppLayout.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import ForbiddenPage from '../pages/ForbiddenPage.jsx'
import NotFoundPage from '../pages/NotFoundPage.jsx'
import PlaceholderPage from '../pages/PlaceholderPage.jsx'
import TeamPage from '../pages/TeamPage.jsx'
import LoginPage from '../pages/auth/LoginPage.jsx'
import RegisterPage from '../pages/auth/RegisterPage.jsx'
import SelectTenantPage from '../pages/auth/SelectTenantPage.jsx'
import CreateWorkspacePage from '../pages/auth/CreateWorkspacePage.jsx'
import ProtectedRoute from './ProtectedRoute.jsx'
import RoleRoute from './RoleRoute.jsx'
import { WorkspaceOutlet } from '../components/resources/ResourceUI.jsx'
import CustomersPage from '../pages/customers/CustomersPage.jsx'
import CustomerRecord, { CustomerForm } from '../pages/customers/CustomerRecord.jsx'
import InvoicesPage from '../pages/invoices/InvoicesPage.jsx'
import InvoiceDetail from '../pages/invoices/InvoiceDetail.jsx'
import { EditInvoice, InvoiceForm } from '../pages/invoices/InvoiceForm.jsx'
import BankImportPage from '../pages/transactions/BankImportPage.jsx'
import TransactionsPage from '../pages/transactions/TransactionsPage.jsx'
import TransactionDetail from '../pages/transactions/TransactionDetail.jsx'
import ReconciliationPage from '../pages/ReconciliationPage.jsx'
import JobsPage from '../pages/JobsPage.jsx'
import ReportsPage from '../pages/ReportsPage.jsx'
import AuditLogsPage from '../pages/AuditLogsPage.jsx'

const pages = [
  { path: '/dashboard', title: 'Dashboard', icon: '▦', group: 'Workspace' },
  { path: '/customers', title: 'Customers', icon: '♙', group: 'Workspace' },
  { path: '/invoices', title: 'Invoices', icon: '▤', group: 'Workspace' },
  { path: '/transactions', title: 'Transactions', icon: '⇄', group: 'Workspace' },
  { path: '/reconciliation', title: 'Reconciliation', icon: '⊞', group: 'Workspace' },
  { path: '/jobs', title: 'Job history', icon: '◷', group: 'Workspace' },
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
      { path: '/workspaces/new', element: <CreateWorkspacePage /> },
      {
        element: <AppLayout pages={pages} />,
        children: [
          ...pages
            .filter(({ path }) =>
              !['/login', '/audit-logs', '/settings', '/dashboard', '/customers', '/invoices', '/transactions', '/reconciliation', '/jobs', '/reports'].includes(path)
            )
            .map(({ path, title, icon }) => ({
              path,
              handle: { title },
              element: <PlaceholderPage title={title} icon={icon} />,
            })),

          {
            element: <WorkspaceOutlet />,
            children: [
              { path: '/dashboard', handle: { title: 'Dashboard' }, element: <Dashboard /> },
              { path: '/reconciliation', handle: { title: 'Reconciliation' }, element: <ReconciliationPage /> },
              { path: '/jobs', handle: { title: 'Job history' }, element: demoMode ? <Navigate to="/dashboard" replace /> : <JobsPage /> },
              { path: '/reports', handle: { title: 'Reports' }, element: <ReportsPage /> },
            ],
          },
          {
            path: '/transactions',
            element: <WorkspaceOutlet />,
            children: [
              { index: true, handle: { title: 'Bank transactions' }, element: <TransactionsPage /> },
              { path: ':id', handle: { title: 'Transaction details' }, element: <TransactionDetail /> },
              {
                element: <RoleRoute allowedRoles={['owner', 'admin']} />,
                children: [{ path: 'import', handle: { title: 'Import bank statement' }, element: <BankImportPage /> }],
              },
            ],
          },

          {
            path: '/customers',
            element: <WorkspaceOutlet />,
            children: [
              { index: true, handle: { title: 'Customers' }, element: <CustomersPage /> },
              { path: ':id', handle: { title: 'Customer' }, element: <CustomerRecord /> },
              {
                element: <RoleRoute allowedRoles={['owner', 'admin']} />,
                children: [
                  { path: 'new', handle: { title: 'Add customer' }, element: <CustomerForm /> },
                  { path: ':id/edit', handle: { title: 'Edit customer' }, element: <CustomerRecord edit /> },
                ],
              },
            ],
          },

          {
            path: '/invoices',
            element: <WorkspaceOutlet />,
            children: [
              { index: true, handle: { title: 'Invoices' }, element: <InvoicesPage /> },
              { path: ':id', handle: { title: 'Invoice' }, element: <InvoiceDetail /> },
              {
                element: <RoleRoute allowedRoles={['owner', 'admin']} />,
                children: [
                  { path: 'new', handle: { title: 'Create invoice' }, element: <InvoiceForm /> },
                  { path: ':id/edit', handle: { title: 'Edit draft invoice' }, element: <EditInvoice /> },
                ],
              },
            ],
          },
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
                element: <WorkspaceOutlet />,
                children: [{ index: true, element: <AuditLogsPage /> }],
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
