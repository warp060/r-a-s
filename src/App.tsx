import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { CustomerDinePage } from './pages/CustomerDinePage';
import { KitchenDashboardPage } from './pages/KitchenDashboardPage';
import { StaffDashboardPage } from './pages/StaffDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dine/:restaurantSlug/:tableToken" element={<CustomerDinePage />} />

          <Route
            path="/kitchen"
            element={
              <ProtectedRoute
                allowedRoles={['kitchen_staff', 'restaurant_admin', 'super_admin']}
              >
                <KitchenDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/staff"
            element={
              <ProtectedRoute
                allowedRoles={['restaurant_staff', 'restaurant_admin', 'super_admin']}
              >
                <StaffDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['restaurant_admin', 'super_admin']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
