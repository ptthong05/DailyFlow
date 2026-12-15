import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastContainer } from './components/ToastContainer';
import { AuthLayout } from './layouts/AuthLayout';
import { UserLayout } from './layouts/UserLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { RoleRoute } from './routes/RoleRoute';

import { LandingPage } from './pages/public/LandingPage';
import { LoginPage } from './pages/public/LoginPage';
import { RegisterPage } from './pages/public/RegisterPage';
import { ForgotPasswordPage } from './pages/public/ForgotPasswordPage';
import { PrivacyPolicyPage } from './pages/public/PrivacyPolicyPage';
import { ResetPasswordPage } from './pages/public/ResetPasswordPage';
import { SetupPasswordPage } from './pages/public/SetupPasswordPage';

import { DashboardPage } from './pages/user/DashboardPage';
import { CalendarPage } from './pages/user/CalendarPage';
import { SchedulesPage } from './pages/user/SchedulesPage';
import { CategoriesPage } from './pages/user/CategoriesPage';
import { StatisticsPage } from './pages/user/StatisticsPage';
import { NotificationsPage } from './pages/user/NotificationsPage';
import { SettingsPage } from './pages/user/SettingsPage';
import { ProfilePage } from './pages/user/ProfilePage';
import { AssistantPage } from './pages/user/AssistantPage';
import { HabitsPage } from './pages/user/HabitsPage';
import { GoalsPage } from './pages/user/GoalsPage';
import { FocusPage } from './pages/user/FocusPage';
import { InstallPage } from './pages/user/InstallPage';

import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminEmailSettingsPage } from './pages/admin/AdminEmailSettingsPage';
import { AdminNotificationsPage } from './pages/admin/AdminNotificationsPage';
import { AdminProfilePage } from './pages/admin/AdminProfilePage';

export function App() {
  return (
    <BrowserRouter>
      <ToastContainer />
      <Routes>
        {/* Public Routes (SRS 9.1) */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        {/* Protected Routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AuthLayout />}>
            <Route path="/setup-password" element={<SetupPasswordPage />} />
          </Route>

          {/* USER Routes (SRS 9.2) */}
          <Route element={<RoleRoute allowedRoles={['USER']} />}>
            <Route element={<UserLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/schedules" element={<SchedulesPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/statistics" element={<StatisticsPage />} />
              <Route path="/habits" element={<HabitsPage />} />
              <Route path="/goals" element={<GoalsPage />} />
              <Route path="/focus" element={<FocusPage />} />
              <Route path="/assistant" element={<AssistantPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/settings/integrations" element={<SettingsPage />} />
              <Route path="/install" element={<InstallPage />} />
            </Route>
          </Route>

          {/* ADMIN Routes (SRS 9.3) */}
          <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/users/:id" element={<AdminUsersPage />} />
              <Route path="/admin/email-google" element={<AdminEmailSettingsPage />} />
              <Route path="/admin/notifications" element={<AdminNotificationsPage />} />
              <Route path="/admin/profile" element={<AdminProfilePage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
