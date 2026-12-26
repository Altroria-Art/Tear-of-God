// หน้าที่: ตารางเส้นทางของทุกหน้าและตัวครอบข้อมูลส่วนกลาง
import { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { lazy } from 'react';
import TierLoader from './components/ui/TierLoader';
import Navbar from './components/layout/Navbar';
import ToastProvider from './components/ui/Toast';
import { UserProvider } from './context/UserContext';
import { BookmarkProvider } from './context/BookmarkContext';
import { ThemeProvider } from './context/ThemeContext';
import ScrollToTop from './components/layout/ScrollToTop';
import ErrorBoundary from './components/layout/ErrorBoundary';
import MobileBottomNav from './components/layout/MobileBottomNav';
import SkipLink from './components/layout/SkipLink';
import AnalyticsTracker from './components/analytics/AnalyticsTracker';
import RequireAuth from './components/auth/RequireAuth';
import { preloadableImport } from './lib/utils/preloadableImport';

// 📍 Lazy-load ตามหน้า (code-splitting) — แยก bundle ใหญ่ (หน้าแรกที่ใช้บ่อยโหลดก่อน,
// หน้าที่ไม่ใช่หน้าแรกค่อยโหลดเมื่อเข้า) ลดขนาด initial JS (ดู bundle warning จาก build)
const homeModule = preloadableImport(() => import('./pages/HomeFeed'));
const HomeFeed = lazy(homeModule.load);
// Fetch Home's code while /api/auth is pending, without mounting the feed or
// requesting guest data before the viewer's identity is known.
if (typeof window !== 'undefined' && window.location.pathname === '/') homeModule.preload();
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Discover = lazy(() => import('./pages/Discover'));
const PopularTemplates = lazy(() => import('./pages/PopularTemplates'));
const PopularHashtags = lazy(() => import('./pages/PopularHashtags'));
const HashtagDetail = lazy(() => import('./pages/HashtagDetail'));
const CategoryPage = lazy(() => import('./pages/CategoryPage'));
const TemplateDetailPage = lazy(() => import('./pages/TemplateDetailPage'));
const CommunityAveragePage = lazy(() => import('./pages/CommunityAveragePage'));
const CommunityParticipants = lazy(() => import('./pages/CommunityParticipants'));
const PostDetail = lazy(() => import('./pages/PostDetail'));
const Create = lazy(() => import('./pages/Create'));
const RankTierList = lazy(() => import('./pages/RankTierList'));
const Profile = lazy(() => import('./pages/Profile'));
const Login = lazy(() => import('./pages/Login'));
const DuelResultPage = lazy(() => import('./pages/DuelResultPage'));

// admin ทั้งโฟลเดอร์ lazy เป็นชุดเดียว — แยก admin chunk ออกจาก user chunk หลัก
const AdminLayout = lazy(() => import('./components/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'));
const AdminUsers = lazy(() => import('./pages/admin/Users'));
const AdminRankings = lazy(() => import('./pages/admin/Rankings'));
const AdminTemplates = lazy(() => import('./pages/admin/Templates'));
const AdminReports = lazy(() => import('./pages/admin/Reports'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageLoader() {
  return (
    <main className="min-h-screen flex items-center justify-center">
      <TierLoader />
    </main>
  );
}

function App() {
  return (
    <Router>
      <ScrollToTop />
      <AnalyticsTracker />
      <ToastProvider>
        <ThemeProvider>
          <UserProvider>
            <BookmarkProvider>
              <SkipLink />
              <Navbar />

            <div id="main-content" tabIndex={-1}>
            <ErrorBoundary>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                <Route path="/" element={<HomeFeed />} />
                <Route path="/login" element={<Login />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                {/* Create is intentionally guest-first: visitors can build a draft,
                    while Create.jsx gates the Publish action when authentication is needed. */}
                <Route path="/create" element={<Create />} />
                <Route path="/rank" element={<RankTierList />} />
                <Route path="/discover" element={<Discover />} />
                <Route path="/discover/templates" element={<PopularTemplates />} />
                <Route path="/discover/hashtags" element={<PopularHashtags />} />
                <Route path="/discover/hashtag/:tag" element={<HashtagDetail />} />
                <Route path="/category/:categoryId" element={<CategoryPage />} />
                <Route path="/template/:templateId" element={<TemplateDetailPage />} />
                <Route path="/template/:templateId/community" element={<CommunityAveragePage />} />
                <Route path="/template/:templateId/participants" element={<CommunityParticipants />} />
                <Route path="/post/:postId" element={<PostDetail />} />
                <Route path="/profile/:userId" element={<Profile />} />
                <Route path="/duel/:id" element={<DuelResultPage />} />

                {/* Protected routes requiring authentication */}
                <Route element={<RequireAuth />}>
                  <Route path="/profile" element={<Profile />} />
                  <Route path="/admin" element={<AdminLayout />}>
                    <Route index element={<AdminDashboard />} />
                    <Route path="users" element={<AdminUsers />} />
                    <Route path="rankings" element={<AdminRankings />} />
                    <Route path="templates" element={<AdminTemplates />} />
                    <Route path="reports" element={<AdminReports />} />
                  </Route>
                </Route>

                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            </ErrorBoundary>
            </div>
            <MobileBottomNav />
            </BookmarkProvider>
          </UserProvider>
        </ThemeProvider>
      </ToastProvider>
    </Router>
  );
}

export default App;
