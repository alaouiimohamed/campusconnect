import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { loginPathFor } from "../auth/returnPath";
import { useAuth } from "../auth/useAuth";
import CommunityAvatar from "../components/community/CommunityAvatar";
import CreateCommunityDialog from "../components/community/CreateCommunityDialog";
import { communityVariant, plural, shortDate } from "../components/community/format";
import PostCard from "../components/community/PostCard";
import PostComposer from "../components/community/PostComposer";
import useInitialPreloader from "../components/community/useInitialPreloader";
import {
  CalendarIcon,
  ChatIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
} from "../components/icons";
import BrandPreloader from "../components/layout/BrandPreloader";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import {
  changerAdhesion,
  getCommunaute,
  getCommunautes,
  getPublications,
} from "../services/communaute";
import "../components/community/community.css";

const SORTS = [
  { value: "recent", label: "Nouveaux" },
  { value: "populaire", label: "Populaires" },
  { value: "commentes", label: "Plus commentés" },
];

/** Fil de publications paginé (« Voir plus » ajoute la page suivante). */
function useFeed({ communaute, fil, tri, reloadKey }) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ status: "loading", items: [], next: null });
  const key = `${communaute}|${fil}|${tri}|${reloadKey}`;
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) {
    setLastKey(key);
    setPage(1);
    setState({ status: "loading", items: [], next: null });
  }

  useEffect(() => {
    const controller = new AbortController();
    getPublications({ communaute, fil, tri, page, signal: controller.signal })
      .then((data) =>
        setState((current) => ({
          status: "ready",
          items: page === 1 ? data.results : [...current.items, ...data.results],
          next: data.next,
          count: data.count,
        })),
      )
      .catch((error) => {
        if (error?.name !== "AbortError") {
          setState((current) => ({ ...current, status: "error" }));
        }
      });
    return () => controller.abort();
  }, [communaute, fil, tri, page, reloadKey]);

  const loadMore = useCallback(() => {
    setState((current) => ({ ...current, status: "loading" }));
    setPage((value) => value + 1);
  }, []);
  return { ...state, page, loadMore };
}

function CommunityLinks({ communities }) {
  return (
    <ul className="community-side__list">
      {communities.map((item) => (
        <li key={item.slug}>
          <Link to={`/communaute/c/${item.slug}`}>
            <CommunityAvatar community={item} />
            <span>
              <span className="community-side__name">c/{item.nom}</span>
              <span className="community-muted">
                {plural(item.nb_membres, "membre")}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CommunityList({ title, communities, emptyText }) {
  return (
    <section className="panel-card community-side__section">
      <h2 className="community-side__title">{title}</h2>
      {communities.length === 0 ? (
        <p className="community-muted">{emptyText}</p>
      ) : (
        <CommunityLinks communities={communities} />
      )}
    </section>
  );
}

function JoinButton({ community, onToggle, busy }) {
  return (
    <button
      type="button"
      className={
        community.est_membre
          ? "community-button community-join community-join--member"
          : "community-button community-button--primary community-join"
      }
      aria-pressed={community.est_membre}
      aria-busy={busy || undefined}
      onClick={onToggle}
    >
      {community.est_membre ? "Membre · Quitter" : "Rejoindre"}
    </button>
  );
}

/** Bannière d'une communauté : bandeau coloré, pastille, nom, adhésion. */
function CommunityBanner({ community, onToggle, busy }) {
  return (
    <header className="community-banner">
      <div
        className={`community-banner__cover community-banner__cover--${communityVariant(community.slug)}`}
      />
      <div className="community-banner__body">
        <CommunityAvatar community={community} size="xl" />
        <div className="community-banner__text">
          <h1>c/{community.nom}</h1>
          <p className="community-muted">
            {plural(community.nb_membres, "membre")} ·{" "}
            {plural(community.nb_publications, "publication")}
          </p>
        </div>
        <JoinButton community={community} onToggle={onToggle} busy={busy} />
      </div>
    </header>
  );
}

/** Carte « À propos » de la colonne latérale d'une communauté. */
function AboutCard({ community }) {
  return (
    <section className="panel-card community-side__section community-about">
      <h2 className="community-side__title">À propos</h2>
      <p>{community.description || "Pas encore de description."}</p>
      <dl className="community-about__stats">
        <div>
          <dt>Membres</dt>
          <dd>{community.nb_membres}</dd>
        </div>
        <div>
          <dt>Publications</dt>
          <dd>{community.nb_publications}</dd>
        </div>
      </dl>
      <p className="community-muted community-about__date">
        <CalendarIcon /> Créée le {shortDate(community.date_creation)}
      </p>
      {community.est_moderateur && (
        <p className="chip chip--sand community-about__mod">
          <UsersIcon /> Vous modérez cette communauté
        </p>
      )}
    </section>
  );
}

/**
 * Espace communautaire (façon Reddit).
 * - /communaute : fil de toutes les communautés, ou de « Mes communautés » ;
 * - /communaute/c/:slug : une communauté (rejoindre, publier, son fil).
 * La lecture est publique ; publier, voter et rejoindre demandent un compte.
 */
export default function CommunityPage() {
  const { slug } = useParams();
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const authenticated = status === "authenticated";
  const initials =
    `${user?.first_name?.[0] ?? ""}${user?.last_name?.[0] ?? ""}`.toUpperCase();

  const [tri, setTri] = useState("recent");
  const [fil, setFil] = useState("tout");
  const [composing, setComposing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");

  const [community, setCommunity] = useState({ slug: null, status: "loading" });
  const [ownCommunities, setMine] = useState([]);
  const [all, setAll] = useState([]);
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState("");

  useEffect(() => {
    document.title = slug ? `c/${slug} · Communauté · Synapse` : "Communauté · Synapse";
  }, [slug]);

  // Changement de communauté : on referme le formulaire.
  const [lastSlug, setLastSlug] = useState(slug);
  if (lastSlug !== slug) {
    setLastSlug(slug);
    setComposing(false);
    setJoinError("");
  }

  useEffect(() => {
    if (status === "loading") return undefined;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    getCommunautes(options)
      .then(setAll)
      .catch(() => {});
    if (authenticated) {
      getCommunautes({ mes: true, ...options })
        .then(setMine)
        .catch(() => {});
    }
    return () => controller.abort();
  }, [status, authenticated, reloadKey]);

  useEffect(() => {
    if (!slug || status === "loading") return undefined;
    const controller = new AbortController();
    getCommunaute(slug, { signal: controller.signal })
      .then((data) => setCommunity({ slug, status: "ready", data }))
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setCommunity({ slug, status: error?.status === 404 ? "missing" : "error" });
      });
    return () => controller.abort();
  }, [slug, status]);

  const feed = useFeed({
    communaute: slug,
    fil: !slug && fil === "abonnements" ? "abonnements" : undefined,
    tri,
    reloadKey: `${reloadKey}|${status}`,
  });

  // Communauté affichée (null pendant le chargement d'une autre).
  const current =
    community.slug === slug && community.status === "ready" ? community.data : null;
  const communityFailed = community.slug === slug && community.status === "error";
  // Après une déconnexion, les adhésions chargées ne s'affichent plus.
  const mine = authenticated ? ownCommunities : [];

  // Premier affichage : préchargeur de marque plutôt qu'une page à moitié
  // remplie (session, communauté et première page du fil).
  const showPreloader = useInitialPreloader(
    status === "loading" ||
      (feed.status === "loading" && feed.items.length === 0) ||
      (Boolean(slug) && community.slug !== slug),
  );

  function requireLogin() {
    navigate(loginPathFor(`${location.pathname}${location.search}`));
  }

  async function toggleMembership() {
    if (!authenticated) return requireLogin();
    if (joinBusy || !current) return;
    setJoinBusy(true);
    setJoinError("");
    try {
      const data = await changerAdhesion(slug, !current.est_membre);
      setCommunity({ slug, status: "ready", data });
      setMine((list) =>
        data.est_membre
          ? [...list.filter((item) => item.slug !== data.slug), data]
          : list.filter((item) => item.slug !== data.slug),
      );
      if (!data.est_membre) setComposing(false);
    } catch {
      setJoinError("L'adhésion n'a pas pu être mise à jour. Réessayez.");
    } finally {
      setJoinBusy(false);
    }
  }

  function openComposer() {
    if (!authenticated) return requireLogin();
    setComposing(true);
  }

  function openCreate() {
    if (!authenticated) return requireLogin();
    setCreating(true);
  }

  if (
    !showPreloader &&
    slug &&
    community.slug === slug &&
    community.status === "missing"
  ) {
    return (
      <div className="page">
        <SiteHeader />
        <main className="community-page">
          <section className="panel-card community-empty">
            <h1>Communauté introuvable</h1>
            <p>Elle a peut-être été renommée ou supprimée.</p>
            <Link
              className="community-button community-button--primary"
              to="/communaute"
            >
              Retour à la communauté
            </Link>
          </section>
        </main>
        <SiteFooter />
      </div>
    );
  }

  const canPost = slug ? Boolean(current?.est_membre) : mine.length > 0;
  const term = search.trim().toLowerCase();
  const discover = all
    .filter((item) => !mine.some((own) => own.slug === item.slug))
    .filter(
      (item) =>
        !term ||
        item.nom.toLowerCase().includes(term) ||
        item.description?.toLowerCase().includes(term),
    );

  return (
    <div className="page">
      <SiteHeader />
      {showPreloader ? (
        <main className="community-page" aria-busy="true">
          <BrandPreloader
            className="brand-preloader--page"
            label="Chargement de la communauté…"
          />
        </main>
      ) : (
        <main className="community-page">
          {slug ? (
            current ? (
              <CommunityBanner
                community={current}
                onToggle={toggleMembership}
                busy={joinBusy}
              />
            ) : communityFailed ? (
              <p className="community-error" role="alert">
                Impossible de charger cette communauté.
              </p>
            ) : (
              <div className="skeleton community-banner--skeleton" role="status">
                Chargement de la communauté…
              </div>
            )
          ) : (
            <header className="community-page__header">
              <div>
                <h1>Communauté</h1>
                <p className="community-muted">
                  Discutez des événements, posez vos questions et retrouvez les
                  étudiants qui partagent vos centres d'intérêt.
                </p>
              </div>
              <button
                type="button"
                className="community-button community-button--primary"
                onClick={openCreate}
              >
                <PlusIcon />
                Créer une communauté
              </button>
            </header>
          )}
          {joinError && (
            <p className="community-error" role="alert">
              {joinError}
            </p>
          )}

          <div className="community-layout">
            <div className="community-feed">
              {composing ? (
                <PostComposer
                  communities={mine}
                  defaultCommunity={slug}
                  onCancel={() => setComposing(false)}
                  onCreated={(post) => navigate(`/communaute/publications/${post.id}`)}
                />
              ) : canPost || !authenticated ? (
                <button type="button" className="composer-bar" onClick={openComposer}>
                  <span className="composer-bar__avatar" aria-hidden="true">
                    {initials || <PlusIcon />}
                  </span>
                  <span className="composer-bar__input">
                    {slug
                      ? `Publier dans c/${current?.nom ?? slug}`
                      : "Lancer une discussion"}
                  </span>
                  <span className="composer-bar__cta" aria-hidden="true">
                    <PlusIcon />
                    <span>Publier</span>
                  </span>
                </button>
              ) : (
                <p className="panel-card community-hint">
                  {slug
                    ? "Rejoignez cette communauté pour y publier."
                    : "Rejoignez une communauté pour lancer une discussion."}
                </p>
              )}

              <div className="feed-toolbar">
                {!slug && authenticated && (
                  <div className="segmented" role="group" aria-label="Fil">
                    <button
                      type="button"
                      aria-pressed={fil === "tout"}
                      onClick={() => setFil("tout")}
                    >
                      Tout
                    </button>
                    <button
                      type="button"
                      aria-pressed={fil === "abonnements"}
                      onClick={() => setFil("abonnements")}
                    >
                      Mes communautés
                    </button>
                  </div>
                )}
                <div className="segmented" role="group" aria-label="Trier par">
                  {SORTS.map((sort) => (
                    <button
                      key={sort.value}
                      type="button"
                      aria-pressed={tri === sort.value}
                      onClick={() => setTri(sort.value)}
                    >
                      {sort.label}
                    </button>
                  ))}
                </div>
              </div>

              {feed.status === "error" && feed.items.length === 0 && (
                <div className="community-error" role="alert">
                  <p>Impossible de charger les publications.</p>
                  <button
                    type="button"
                    className="community-button"
                    onClick={() => setReloadKey((value) => value + 1)}
                  >
                    Réessayer
                  </button>
                </div>
              )}
              {feed.status === "loading" && feed.items.length === 0 && (
                <div className="skeleton community-feed__skeleton" role="status">
                  Chargement des publications…
                </div>
              )}
              {feed.status === "ready" && feed.items.length === 0 && (
                <section className="panel-card community-empty">
                  <ChatIcon />
                  <h2>Rien par ici pour l'instant</h2>
                  <p className="community-muted">
                    {!slug && fil === "abonnements"
                      ? "Les publications des communautés que vous rejoignez apparaîtront ici."
                      : "Soyez la première personne à lancer une discussion."}
                  </p>
                </section>
              )}

              {feed.items.length > 0 && (
                <ul className="post-list" aria-label="Publications">
                  {feed.items.map((post) => (
                    <li key={post.id}>
                      <PostCard post={post} showCommunity={!slug} />
                    </li>
                  ))}
                </ul>
              )}
              {feed.next && (
                <button
                  type="button"
                  className="community-button feed-more"
                  onClick={feed.loadMore}
                  disabled={feed.status === "loading"}
                >
                  {feed.status === "loading" ? "Chargement…" : "Voir plus"}
                </button>
              )}
              {feed.status === "error" && feed.items.length > 0 && (
                <p className="community-error" role="alert">
                  La suite n'a pas pu être chargée.
                </p>
              )}
            </div>

            <aside className="community-side" aria-label="Communautés">
              {slug && (
                <Link
                  className="community-button community-side__back"
                  to="/communaute"
                >
                  ← Tout le fil
                </Link>
              )}
              {current && <AboutCard community={current} />}
              {authenticated && (
                <CommunityList
                  title="Mes communautés"
                  communities={mine}
                  emptyText="Vous n'avez rejoint aucune communauté."
                />
              )}
              <section className="panel-card community-side__section">
                <h2 className="community-side__title">Découvrir</h2>
                <div className="community-search">
                  <SearchIcon />
                  <label className="visually-hidden" htmlFor="community-search">
                    Rechercher une communauté
                  </label>
                  <input
                    id="community-search"
                    type="search"
                    placeholder="Rechercher…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                {discover.length === 0 ? (
                  <p className="community-muted">Aucune communauté trouvée.</p>
                ) : (
                  <CommunityLinks communities={discover.slice(0, 8)} />
                )}
                <button
                  type="button"
                  className="community-button community-side__create"
                  onClick={openCreate}
                >
                  <PlusIcon />
                  Créer une communauté
                </button>
              </section>
            </aside>
          </div>
        </main>
      )}
      <SiteFooter />

      {creating && (
        <CreateCommunityDialog
          onCancel={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false);
            setReloadKey((value) => value + 1);
            navigate(`/communaute/c/${created.slug}`);
          }}
        />
      )}
    </div>
  );
}
