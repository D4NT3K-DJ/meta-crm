import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { OrganizationProvider } from './context/OrganizationContext';
import { ThemeProvider } from './context/ThemeContext';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Contacts } from './pages/Contacts';
import { Conversations } from './pages/ConversationsList';
import { ConversationDetail } from './pages/ConversationDetail';
import { Pipeline } from './pages/Pipeline';
import { Activities } from './pages/Activities';
import { Tags } from './pages/Tags';
import { Settings } from './pages/Settings';
import { Billing } from './pages/Billing';
import { Campaigns } from './pages/Campaigns';
import { Analytics } from './pages/Analytics';
import { FormsBuilder } from './pages/FormsBuilder';
import { Quotes } from './pages/Quotes';
import { TasksCalendar } from './pages/TasksCalendar';
import { PublicLeadForm } from './pages/PublicLeadForm';
import { PrivacyPolicy } from './pages/PrivacyPolicy';
import { TermsOfService } from './pages/TermsOfService';
import { DataDeletionStatus } from './pages/DataDeletionStatus';

function PrivateRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-sky-500 border-t-transparent"></div>
      </div>
    );
  }

  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

function PublicRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-sky-500 border-t-transparent"></div>
      </div>
    );
  }

  return isAuthenticated ? <Navigate to="/dashboard" replace /> : children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/f/:slug" element={<PublicLeadForm />} />
      <Route path="/privacidad" element={<PrivacyPolicy />} />
      <Route path="/terminos" element={<TermsOfService />} />
      <Route path="/eliminacion-datos" element={<DataDeletionStatus />} />

      <Route element={<PrivateRoute><Layout /></PrivateRoute>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/contacts" element={<Contacts />} />
        <Route path="/contacts/:id" element={<Contacts />} />
        <Route path="/conversations" element={<Conversations />} />
        <Route path="/conversations/:id" element={<ConversationDetail />} />
        <Route path="/campaigns" element={<Campaigns />} />
        <Route path="/forms" element={<FormsBuilder />} />
        <Route path="/quotes" element={<Quotes />} />
        <Route path="/tasks" element={<TasksCalendar />} />
        <Route path="/pipeline" element={<Pipeline />} />
        <Route path="/activities" element={<Activities />} />
        <Route path="/tags" element={<Tags />} />
        <Route path="/billing" element={<Billing />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/settings" element={<Settings />} />
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <AuthProvider>
      <OrganizationProvider>
        <ThemeProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </ThemeProvider>
      </OrganizationProvider>
    </AuthProvider>
  );
}

export default App;
