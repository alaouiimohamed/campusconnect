import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import AuthProvider from "./auth/AuthProvider";
import { ORGANIZER_ROLES } from "./auth/roles";
import { loginPathFor } from "./auth/returnPath";
import { RedirectIfAuthenticated, RequireAuth } from "./auth/routes";
import { useAuth } from "./auth/useAuth";
import FavoritesProvider from "./favorites/FavoritesProvider";
import PageMotion from "./components/layout/PageMotion";
import AccountChoicePage from "./pages/AccountChoicePage";
import CataloguePage from "./pages/CataloguePage";
import CommunityPage from "./pages/CommunityPage";
import CreateEventPage from "./pages/CreateEventPage";
import EditEventPage from "./pages/EditEventPage";
import EventDetailPage from "./pages/EventDetailPage";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import MesInscriptionsPage from "./pages/MesInscriptionsPage";
import NotificationsPage from "./pages/NotificationsPage";
import PaymentReturnPage from "./pages/PaymentReturnPage";
import OrganizerRegisterPage from "./pages/OrganizerRegisterPage";
import AdminCategoriesPage from "./pages/admin/AdminCategoriesPage";
import AdminDashboardPage from "./pages/admin/AdminDashboardPage";
import AdminUsersPage from "./pages/admin/AdminUsersPage";
import AdminValidationPage from "./pages/admin/AdminValidationPage";
import OrganizerDashboardPage from "./pages/organisateur/OrganizerDashboardPage";
import OrganizerEventsPage from "./pages/organisateur/OrganizerEventsPage";
import ParticipantsPage from "./pages/organisateur/ParticipantsPage";
import WaitlistPage from "./pages/organisateur/WaitlistPage";
import PostPage from "./pages/PostPage";
import ProfilePage from "./pages/ProfilePage";
import QuizPage from "./pages/QuizPage";
import RegisterPage from "./pages/RegisterPage";
import SpacePage from "./pages/SpacePage";
import StudentHomePage from "./pages/StudentHomePage";
import VerifyEmailPage from "./pages/VerifyEmailPage";


const SplashCursor = lazy(() => import("./components/layout/SplashCursor"));

/** /accueil : accueil personnalisé de l'étudiant, espace provisoire sinon. */
function AccueilPage() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") return <StudentHomePage sessionLoading />;
  if (status !== "authenticated") {
    return (
      <Navigate to={loginPathFor(`${location.pathname}${location.search}`)} replace />
    );
  }

  return user?.role === "ETUDIANT" ? (
    <StudentHomePage />
  ) : (
    <SpacePage title="Accueil" />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <FavoritesProvider>
        <>
          <Suspense fallback={null}>
            <SplashCursor
              colors={["#1e847f", "#ecc19c"]}
              rainbow={false}
              colorSpeed={0.35}
              intensity={0.15}
              force={0.2}
              size={0.25}
              quality="low"
              theme="light"
              intro={false}
              zIndex={5}
            />
          </Suspense>
          <PageMotion>
            <Routes>
            <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />
            <Route path="/reinitialiser-mot-de-passe/:uid/:token" element={<ResetPasswordPage />} />
              <Route path="/" element={<HomePage />} />
              <Route path="/evenements" element={<CataloguePage />} />
              <Route path="/evenements/:id" element={<EventDetailPage />} />
              {/* Communauté : lecture publique, écriture avec un compte. */}
              <Route path="/communaute" element={<CommunityPage />} />
              <Route path="/communaute/c/:slug" element={<CommunityPage />} />
              <Route path="/communaute/publications/:id" element={<PostPage />} />
              <Route path="/inscription" element={<RegisterPage />} />
              <Route path="/verifier-email/:uid/:token" element={<VerifyEmailPage />} />
              <Route
                path="/organisateur/inscription"
                element={<OrganizerRegisterPage />}
              />
              <Route
                path="/inscription/choix"
                element={<AccountChoicePage mode="inscription" />}
              />
              <Route element={<RedirectIfAuthenticated />}>
                <Route path="/connexion" element={<LoginPage />} />
                <Route
                  path="/connexion/choix"
                  element={<AccountChoicePage mode="connexion" />}
                />
              </Route>
              <Route element={<RedirectIfAuthenticated space="organisateur" />}>
                <Route
                  path="/organisateur/connexion"
                  element={<LoginPage space="organisateur" />}
                />
              </Route>
              <Route path="/accueil" element={<AccueilPage />} />
              <Route element={<RequireAuth role="ETUDIANT" />}>
                <Route path="/bienvenue" element={<QuizPage />} />
                <Route path="/mes-inscriptions" element={<MesInscriptionsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profil" element={<ProfilePage />} />
                <Route path="/paiement/retour" element={<PaymentReturnPage />} />
              </Route>
              <Route element={<RequireAuth role={ORGANIZER_ROLES} />}>
                <Route path="/organisateur" element={<OrganizerDashboardPage />} />
                <Route
                  path="/organisateur/evenements"
                  element={<OrganizerEventsPage />}
                />
                <Route
                  path="/organisateur/participants"
                  element={<ParticipantsPage />}
                />
                <Route
                  path="/organisateur/evenements/:id/participants"
                  element={<ParticipantsPage />}
                />
                <Route path="/organisateur/liste-attente" element={<WaitlistPage />} />
                <Route
                  path="/organisateur/evenements/nouveau"
                  element={<CreateEventPage />}
                />
                <Route
                  path="/organisateur/evenements/:id/modifier"
                  element={<EditEventPage />}
                />
              </Route>
              <Route element={<RequireAuth role="ADMIN" />}>
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="/admin/validation" element={<AdminValidationPage />} />
                <Route path="/admin/categories" element={<AdminCategoriesPage />} />
                <Route path="/admin/utilisateurs" element={<AdminUsersPage />} />
              </Route>
            </Routes>
          </PageMotion>
        </>
      </FavoritesProvider>
    </AuthProvider>
  );
}
