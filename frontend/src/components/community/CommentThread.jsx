import { useId, useState } from "react";
import { Link, useLocation } from "react-router";
import { loginPathFor } from "../../auth/returnPath";
import { useAuth } from "../../auth/useAuth";
import {
  commenter,
  supprimerCommentaire,
  voterCommentaire,
} from "../../services/communaute";
import ConfirmDialog from "../dialog/ConfirmDialog";
import { fullDate, timeAgo } from "./format";
import { buildTree } from "./thread";
import VoteControl from "./VoteControl";

/** Zone de saisie d'un commentaire ou d'une réponse. */
export function CommentForm({
  publicationId,
  parent = null,
  onCreated,
  onCancel,
  autoFocus,
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    if (!text.trim()) {
      setError("Écrivez un message avant d'envoyer.");
      return;
    }
    setError("");
    setSending(true);
    try {
      const comment = await commenter(publicationId, { contenu: text.trim(), parent });
      setText("");
      onCreated(comment);
    } catch {
      setError("Le commentaire n'a pas pu être envoyé. Réessayez.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="comment-form" onSubmit={handleSubmit} noValidate>
      <label className="visually-hidden" htmlFor={id}>
        {parent ? "Votre réponse" : "Votre commentaire"}
      </label>
      <textarea
        id={id}
        className="comment-form__input"
        rows={parent ? 2 : 3}
        maxLength={5000}
        placeholder={parent ? "Répondre…" : "Participez à la discussion…"}
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        // Ouvert à la demande (bouton « Répondre ») : le focus suit.
        autoFocus={autoFocus}
      />
      {error && (
        <p id={`${id}-error`} className="community-error" role="alert">
          {error}
        </p>
      )}
      <div className="comment-form__actions">
        {onCancel && (
          <button type="button" className="community-button" onClick={onCancel}>
            Annuler
          </button>
        )}
        <button
          type="submit"
          className="community-button community-button--primary"
          aria-busy={sending || undefined}
        >
          {sending ? "Envoi…" : parent ? "Répondre" : "Commenter"}
        </button>
      </div>
    </form>
  );
}

const MAX_DEPTH = 6;

function Comment({ node, depth, publicationId, onCreated, onDeleted }) {
  const { status } = useAuth();
  const location = useLocation();
  const [replying, setReplying] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const author = node.supprime ? "[supprimé]" : (node.auteur?.nom ?? "Compte supprimé");

  async function handleDelete() {
    setDeleting(true);
    try {
      await supprimerCommentaire(node.id);
      setConfirming(false);
      onDeleted(node.id);
    } catch {
      setConfirming(false);
      setDeleteError("Le commentaire n'a pas pu être supprimé.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    // Au-delà de MAX_DEPTH niveaux, les réponses ne sont plus décalées.
    <li className={depth >= MAX_DEPTH ? "comment comment--flat" : "comment"}>
      <div className="comment__line">
        <button
          type="button"
          className="comment__collapse"
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? "Déplier" : "Replier"} le commentaire de ${author}`}
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? "+" : "−"}
        </button>
        <p className="post-meta">
          <span className={node.supprime ? "comment__deleted" : undefined}>
            {author}
          </span>
          <span aria-hidden="true">·</span>
          <time dateTime={node.date_creation} title={fullDate(node.date_creation)}>
            {timeAgo(node.date_creation)}
          </time>
          {collapsed && node.replies.length > 0 && (
            <span className="community-muted">
              ({node.replies.length} réponse{node.replies.length > 1 ? "s" : ""})
            </span>
          )}
        </p>
      </div>

      {!collapsed && (
        <div className="comment__body">
          {node.supprime ? (
            <p className="comment__deleted">Ce commentaire a été supprimé.</p>
          ) : (
            <p className="comment__text">{node.contenu}</p>
          )}

          {!node.supprime && (
            <div className="comment__actions">
              <VoteControl
                compact
                score={node.score}
                myVote={node.mon_vote}
                label={`le commentaire de ${author}`}
                onVote={(valeur) => voterCommentaire(node.id, valeur)}
              />
              {status === "authenticated" ? (
                <button
                  type="button"
                  className="text-button"
                  aria-expanded={replying}
                  onClick={() => setReplying((value) => !value)}
                >
                  Répondre
                </button>
              ) : (
                <Link
                  className="text-button"
                  to={loginPathFor(`${location.pathname}${location.search}`)}
                >
                  Répondre
                </Link>
              )}
              {node.peut_supprimer && (
                <button
                  type="button"
                  className="text-button text-button--danger"
                  onClick={() => setConfirming(true)}
                >
                  Supprimer
                </button>
              )}
            </div>
          )}
          {deleteError && (
            <p className="community-error" role="alert">
              {deleteError}
            </p>
          )}

          {replying && (
            <CommentForm
              autoFocus
              publicationId={publicationId}
              parent={node.id}
              onCancel={() => setReplying(false)}
              onCreated={(comment) => {
                setReplying(false);
                onCreated(comment);
              }}
            />
          )}

          {node.replies.length > 0 && (
            <ul className="comment-list comment-list--nested">
              {node.replies.map((child) => (
                <Comment
                  key={child.id}
                  node={child}
                  depth={depth + 1}
                  publicationId={publicationId}
                  onCreated={onCreated}
                  onDeleted={onDeleted}
                />
              ))}
            </ul>
          )}
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          title="Supprimer ce commentaire ?"
          confirmLabel="Supprimer"
          cancelLabel="Garder"
          busy={deleting}
          busyLabel="Suppression…"
          onConfirm={handleDelete}
          onCancel={() => setConfirming(false)}
        >
          <p>Les réponses resteront visibles dans la discussion.</p>
        </ConfirmDialog>
      )}
    </li>
  );
}

/** Fil de commentaires arborescent d'une publication. */
export default function CommentThread({
  comments,
  publicationId,
  onCreated,
  onDeleted,
}) {
  const tree = buildTree(comments);
  if (tree.length === 0) {
    return (
      <p className="community-muted comment-empty">
        Aucun commentaire pour l'instant. Lancez la discussion !
      </p>
    );
  }
  return (
    <ul className="comment-list">
      {tree.map((node) => (
        <Comment
          key={node.id}
          node={node}
          depth={0}
          publicationId={publicationId}
          onCreated={onCreated}
          onDeleted={onDeleted}
        />
      ))}
    </ul>
  );
}
