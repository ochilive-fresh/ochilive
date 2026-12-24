import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AuthScreen from '../components/AuthScreen';
import GoogleAuthCallbackPage from '../pages/GoogleAuthCallbackPage';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import ResetPasswordPage from '../pages/ResetPasswordPage';
import HomePage from '../pages/HomePage';
import DiscoverPage from '../pages/DiscoverPage';
import MoreUpcomingShowsPage from '../pages/MoreUpcomingShowsPage';
import MorePopularClipsPage from '../pages/MorePopularClipsPage';
import ActivityPage from '../pages/ActivityPage';
import WalletShell from '../pages/wallet/WalletShell';
import WalletOverview from '../pages/wallet/WalletOverview';
import WalletRevenue from '../pages/wallet/WalletRevenue';
import WalletTransactions from '../pages/wallet/WalletTransactions';
import WalletWithdrawals from '../pages/wallet/WalletWithdrawals';
import ProfilePage from '../pages/ProfilePage';
import NotificationsPage from '../pages/NotificationsPage';
import MessagesPage from '../pages/MessagesPage';
import SettingsPage from '../pages/SettingsPage';
import LegalPage from '../pages/LegalPage';
import AboutPage from '../pages/AboutPage';
import ContactPage from '../pages/ContactPage';
import RoomsPage from '../pages/RoomsPage';
import RoomPage from '../pages/RoomPage';
import ProtectedRoute from './ProtectedRoute';
import AdminRoute from './AdminRoute';

const UploadPage = lazy(() => import('../pages/UploadPage'));
const LiveViewerPage = lazy(() => import('../pages/LiveViewerPage'));
const AdminOverviewPage = lazy(() => import('../pages/admin/AdminOverviewPage'));
const AdminUsersPage = lazy(() => import('../pages/admin/AdminUsersPage'));
const AdminFollowerPage = lazy(() => import('../pages/admin/AdminFollowerPage'));
const AdminPrizeClaimsPage = lazy(() => import('../pages/admin/AdminPrizeClaimsPage'));
const AdminContentPage = lazy(() => import('../pages/admin/AdminContentPage'));
const AdminRoomsPage = lazy(() => import('../pages/admin/AdminRoomsPage'));
const AdminActivityPage = lazy(() => import('../pages/admin/AdminActivityPage'));
const AdminAdsPage = lazy(() => import('../pages/admin/AdminAdsPage'));
const AdminRoomManagementPage = lazy(() => import('../pages/admin/AdminRoomManagementPage'));

const RouteFallback = () => (
  <div className="flex min-h-[40dvh] items-center justify-center">
    <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-[var(--ochi-accent)]" aria-label="Loading" />
  </div>
);

function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/signup" element={<AuthScreen />} />
      <Route path="/login" element={<AuthScreen />} />
      <Route path="/auth/google/callback" element={<GoogleAuthCallbackPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/terms" element={<LegalPage tab="terms" />} />
      <Route path="/privacy" element={<LegalPage tab="privacy" />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/home" element={<HomePage />} />
      <Route path="/video/:videoId" element={<HomePage />} />
      <Route path="/discover" element={<DiscoverPage />} />
      <Route path="/rooms" element={<RoomsPage />} />
      <Route path="/rooms/:roomKey" element={<ProtectedRoute><RoomPage /></ProtectedRoute>} />
      <Route path="/discover/more-upcoming-shows" element={<MoreUpcomingShowsPage />} />
      <Route path="/discover/more-popular-clips" element={<MorePopularClipsPage />} />
      <Route path="/activity" element={<ActivityPage />} />
      <Route path="/messages" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
      <Route path="/messages/:conversationId" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
      <Route path="/wallet" element={<ProtectedRoute><WalletShell /></ProtectedRoute>} />
      <Route path="/wallet/overview" element={<ProtectedRoute><WalletOverview /></ProtectedRoute>} />
      <Route path="/wallet/revenue" element={<ProtectedRoute><WalletRevenue /></ProtectedRoute>} />
      <Route path="/wallet/transactions" element={<ProtectedRoute><WalletTransactions /></ProtectedRoute>} />
      <Route path="/wallet/withdrawals" element={<ProtectedRoute><WalletWithdrawals /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      <Route path="/profile/:username" element={<ProfilePage />} />
      <Route path="/upload" element={<UploadPage />} />
      <Route path="/live/:roomId" element={<ProtectedRoute><LiveViewerPage /></ProtectedRoute>} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
      <Route path="/admin" element={<AdminRoute><AdminOverviewPage /></AdminRoute>} />
      <Route path="/admin/users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
      <Route path="/admin/followers" element={<AdminRoute><AdminFollowerPage /></AdminRoute>} />
      <Route path="/admin/prize-claims" element={<AdminRoute><AdminPrizeClaimsPage /></AdminRoute>} />
      <Route path="/admin/content" element={<AdminRoute><AdminContentPage /></AdminRoute>} />
      <Route path="/admin/rooms" element={<AdminRoute><AdminRoomsPage /></AdminRoute>} />
      <Route path="/admin/room-management" element={<AdminRoute><AdminRoomManagementPage /></AdminRoute>} />
      <Route path="/admin/ads" element={<AdminRoute><AdminAdsPage /></AdminRoute>} />
      <Route path="/admin/activity" element={<AdminRoute><AdminActivityPage /></AdminRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}

export default AppRoutes;
