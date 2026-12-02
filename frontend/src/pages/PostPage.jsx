import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { loginPathFor } from "../auth/returnPath";
import { useAuth } from "../auth/useAuth";
import CommentThread, { CommentForm } from "../components/community/CommentThread";
import { plural } from "../components/community/format";
import useInitialPreloader from "../components/community/useInitialPreloader";
import { LinkedEvent, PostMeta, ShareButton } from "../components/community/PostCard";
import VoteControl from "../components/community/VoteControl";
import ConfirmDialog from "../components/dialog/ConfirmDialog";
import { ArrowLeftIcon } from "../components/icons";
import BrandPreloader from "../components/layout/BrandPreloader";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import {
  getCommentaires,
  getPublication,
  supprimerPublication,
  voterPublication,
} from "../services/communaute";
import "../components/community/community.css";

/**
 * Publication et sa discussion : /communaute/publications/:id.
 * Commenter et répondre demandent un compte ; l'auteur, les modérateurs de
 * la communauté et les administrateurs peuvent supprimer.
 */
export default function PostPage() {
  const { id } = useParams();
  const { status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState({ status: "loading", id });
  const [comments, setComments] = useState({ status: "loading", items: [] });
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    if (status === "loading") return undefined;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([getPublication(id, options), getCommentaires(id, options)])
      .then(([post, items]) => {
        setState({ status: "ready", id, post });
        setComments({ status: "ready", items });
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setState({ status: error?.status === 404 ? "missing" : "error", id });
      });
    return () => controller.abort();
  }, [id, status, attempt]);

  const post = state.status === "ready" && state.id === id ? state.post : null;
  const showPreloader = useInitialPreloader(
    status === "loading" ||
      state.status === "loading" ||
      (state.status === "ready" && !post),
  );

  useEffect(() => {
    if (post) document.title = `${post.titre} · Communauté · Synapse`;
  }, [post]);

  function addComment(comment) {
    setComments((current) => ({ ...current, items: [...current.items, comment] }));
  }

  function markDeleted(commentId) {
    setComments((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === commentId
          ? {
              ...item,
              supprime: true,
              contenu: "",
              auteur: null,
              peut_supprimer: false,
            }
          : item,
      ),
    }));
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await supprimerPublication(post.id);
      navigate(`/communaute/c/${post.communaute}`, { replace: true });
    } catch {
      setConfirming(false);
      setDeleting(false);
      setDeleteError("La publication n'a pas pu être supprimée.");
    }
  }

  const visibleComments = comments.items.filter((item) => !item.supprime).length;

  return (
    <div className="page">
      <SiteHeader />
      {showPreloader ? (
        <main className="community-page" aria-busy="true">
          <BrandPreloader
            className="brand-preloader--page"
            label="Chargement de la discussion…"
          />
        </main>
      ) : (
        <main className="community-page community-page--narrow">
          <Link
            className="text-button post-page__back"
            to={post ? `/communaute/c/${post.communaute}` : "/communaute"}
          >
            <ArrowLeftIcon />
            {post ? `c/${post.communaute_nom}` : "Communauté"}
          </Link>

          {(state.status === "loading" || (state.status === "ready" && !post)) && (
            <div className="skeleton community-feed__skeleton" role="status">
              Chargement de la publication…
            </div>
          )}
          {state.status === "missing" && (
            <section className="panel-card community-empty">
              <h1>Publication introuvable</h1>
              <p className="community-muted">Elle a peut-être été supprimée.</p>
              <Link
                className="community-button community-button--primary"
                to="/communaute"
              >
                Retour à la communauté
              </Link>
            </section>
          )}
          {state.status === "error" && (
            <div className="community-error" role="alert">
              <p>Impossible de charger cette publication.</p>
              <button
                type="button"
                className="community-button"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Réessayer
              </button>
            </div>
          )}

          {post && (
            <>
              <article className="post-detail panel-card">
                <VoteControl
                  score={post.score}
                  myVote={post.mon_vote}
                  label={`la publication « ${post.titre} »`}
                  onVote={(valeur) => voterPublication(post.id, valeur)}
                />
                <div className="post-detail__body">
                  <PostMeta post={post} />
                  <h1 className="post-detail__title">{post.titre}</h1>
                  {post.contenu && (
                    <div className="post-detail__content">{post.contenu}</div>
                  )}
                  <LinkedEvent event={post.evenement_detail} />
                  <div className="post-card__actions">
                    <ShareButton post={post} />
                    {post.peut_supprimer && (
                      <button
                        type="button"
                        className="text-button text-button--danger"
                        onClick={() => setConfirming(true)}
                      >
                        Supprimer la publication
                      </button>
                    )}
                  </div>
                  {deleteError && (
                    <p className="community-error" role="alert">
                      {deleteError}
                    </p>
                  )}
                </div>
              </article>

              <section
                id="commentaires"
                className="panel-card post-comments"
                aria-labelledby="comments-title"
              >
                <h2 id="comments-title" className="post-comments__title">
                  {plural(visibleComments, "commentaire")}
                </h2>
                {status === "authenticated" ? (
                  <CommentForm publicationId={post.id} onCreated={addComment} />
                ) : (
                  <p className="community-hint">
                    <Link to={loginPathFor(`${location.pathname}${location.search}`)}>
                      Connectez-vous
                    </Link>{" "}
                    pour participer à la discussion.
                  </p>
                )}
                <CommentThread
                  comments={comments.items}
                  publicationId={post.id}
                  onCreated={addComment}
                  onDeleted={markDeleted}
                />
              </section>
            </>
          )}
        </main>
      )}
      <SiteFooter />

      {confirming && post && (
        <ConfirmDialog
          title="Supprimer cette publication ?"
          confirmLabel="Supprimer"
          cancelLabel="Garder"
          busy={deleting}
          busyLabel="Suppression…"
          onConfirm={handleDelete}
          onCancel={() => setConfirming(false)}
        >
          <p>La publication et toute sa discussion seront définitivement supprimées.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
