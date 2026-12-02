import { Route, Routes } from "react-router";
import AuthProvider from "./auth/AuthProvider";
import AccountChoicePage from "./pages/AccountChoicePage";
import { ORGANIZER_ROLES } from "./auth/roles";
import { RedirectIfAuthenticated, RequireAuth } from "./auth/routes";
import CataloguePage from "./pages/CataloguePage";
import CreateEventPage from "./pages/CreateEventPage";
import EditEventPage from "./pages/EditEventPage";
import EventDetailPage from "./pages/EventDetailPage";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import OrganizerRegisterPage from "./pages/OrganizerRegisterPage";
import RegisterPage from "./pages/RegisterPage";
import SpacePage from "./pages/SpacePage";

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/evenements" element={<CataloguePage />} />
        <Route path="/evenements/:id" element={<EventDetailPage />} />
        <Route path="/inscription" element={<RegisterPage />} />
        <Route path="/organisateur/inscription" element={<OrganizerRegisterPage />} />
        <Route
          path="/inscription/choix"
          element={<AccountChoicePage mode="inscription" />}
        />
        <Route element={<RedirectIfAuthenticated />}>
          <Route path="/connexion" element={<LoginPage />} />
          <Route
            path="/organisateur/connexion"
            element={<LoginPage space="organisateur" />}
          />
          <Route
            path="/connexion/choix"
            element={<AccountChoicePage mode="connexion" />}
          />
        </Route>
        <Route element={<RequireAuth />}>
          <Route path="/accueil" element={<SpacePage title="Accueil" />} />
        </Route>
        <Route element={<RequireAuth role={ORGANIZER_ROLES} />}>
          <Route
            path="/organisateur"
            element={<SpacePage title="Espace organisateur" canCreateEvent />}
          />
          <Route
            path="/organisateur/evenements/nouveau"
            element={<CreateEventPage />}
          />
          <Route
            path="/organisateur/evenements/:id/modifier"
            element={<EditEventPage />}
          />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
