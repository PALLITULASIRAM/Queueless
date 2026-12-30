import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { Loading } from '@/components/ui';
import Landing from '@/pages/Landing';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import CustomerLayout from '@/layouts/CustomerLayout';
import CustomerDashboard from '@/pages/customer/Dashboard';
import Discover from '@/pages/customer/Discover';
import Booking from '@/pages/customer/Booking';
import TokenDisplay from '@/pages/customer/TokenDisplay';
import LiveTracking from '@/pages/customer/LiveTracking';
import NotificationCenter from '@/pages/customer/NotificationCenter';
import History from '@/pages/customer/History';
import Profile from '@/pages/Profile';
import StaffLayout from '@/layouts/StaffLayout';
import StaffDashboard from '@/pages/staff/Dashboard';
import QueueManagement from '@/pages/staff/QueueManagement';
import CounterManagement from '@/pages/staff/CounterManagement';
import AdminLayout from '@/layouts/AdminLayout';
import AdminDashboard from '@/pages/admin/Dashboard';
import AIPrediction from '@/pages/admin/AIPrediction';
import AgentPage from '@/pages/admin/AgentPage';
import AIIntelligence from '@/pages/admin/AIIntelligence';
import FloorMap from '@/pages/admin/FloorMap';

function Protected({ children, roles }: { children: ReactNode; roles?: string[] }) {
  const { session, profile, loading } = useAuth();
  if (loading) return <Loading />;
  if (!session) return <Navigate to="/login" replace />;
  if (roles && profile && !roles.includes(profile.role)) {
    const home = profile.role === 'customer' ? '/app' : profile.role === 'staff' ? '/staff' : '/admin';
    return <Navigate to={home} replace />;
  }
  return <>{children}</>;
}

function RoleRedirect() {
  const { session, profile, loading } = useAuth();
  if (loading) return <Loading />;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return <Loading label="Loading profile…" />;
  if (profile.role === 'admin') return <Navigate to="/admin" replace />;
  if (profile.role === 'staff') return <Navigate to="/staff" replace />;
  return <Navigate to="/app" replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/go" element={<RoleRedirect />} />

            <Route path="/app" element={<Protected><CustomerLayout /></Protected>}>
              <Route index element={<CustomerDashboard />} />
              <Route path="discover" element={<Discover />} />
              <Route path="book/:centerId" element={<Booking />} />
              <Route path="token/:tokenId" element={<TokenDisplay />} />
              <Route path="track/:tokenId" element={<LiveTracking />} />
              <Route path="notifications" element={<NotificationCenter />} />
              <Route path="history" element={<History />} />
              <Route path="profile" element={<Profile />} />
            </Route>

            <Route path="/staff" element={<Protected roles={['staff', 'admin']}><StaffLayout /></Protected>}>
              <Route index element={<StaffDashboard />} />
              <Route path="queue" element={<QueueManagement />} />
              <Route path="counters" element={<CounterManagement />} />
              <Route path="profile" element={<Profile />} />
            </Route>

            <Route path="/admin" element={<Protected roles={['admin']}><AdminLayout /></Protected>}>
              <Route index element={<AdminDashboard />} />
              <Route path="prediction" element={<AIPrediction />} />
              <Route path="intelligence" element={<AIIntelligence />} />
              <Route path="agent" element={<AgentPage />} />
              <Route path="floormap" element={<FloorMap />} />
              <Route path="queue" element={<QueueManagement />} />
              <Route path="counters" element={<CounterManagement />} />
              <Route path="profile" element={<Profile />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
