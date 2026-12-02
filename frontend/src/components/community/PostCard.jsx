import { useState } from "react";
import { Link } from "react-router";
import { voterPublication } from "../../services/communaute";
import { CalendarIcon, ChatIcon, CheckIcon, ShareIcon } from "../icons";
import CommunityAvatar from "./CommunityAvatar";
import { fullDate, plural, timeAgo } from "./format";
import VoteControl from "./VoteControl";

const EXCERPT_LENGTH = 220;

function excerpt(text) {
  if (!text || text.length <= EXCERPT_LENGTH) return text;
  return `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…`;
}

/** Lien vers l'événement rattaché à une publication. */
export function LinkedEvent({ event }) {
  if (!event) return null;
  return (
    <Link className="linked-event" to={`/evenements/${event.id}`}>
      <span className="linked-event__icon" aria-hidden="true">
        <CalendarIcon />
      </span>
      <span className="linked-event__text">
        <span className="linked-event__label">Événement lié</span>
        <strong>{event.titre}</strong>
        {event.date_debut && (
          <span className="linked-event__date">{fullDate(event.date_debut)}</span>
        )}
      </span>
    </Link>
  );
}

/** En-tête d'une publication : communauté, auteur, date. */
export function PostMeta({ post, showCommunity = true }) {
  return (
    <p className="post-meta">
      {showCommunity && (
        <>
          <Link
            className="post-meta__community"
            to={`/communaute/c/${post.communaute}`}
          >
            <CommunityAvatar community={post} size="sm" />
            c/{post.communaute_nom}
          </Link>
          <span aria-hidden="true">·</span>
        </>
      )}
      <span>{post.auteur ? post.auteur.nom : "Compte supprimé"}</span>
      {post.auteur && post.auteur.role !== "ETUDIANT" && (
        <span className="chip chip--sand post-meta__role">
          {post.auteur.role === "ADMIN" ? "Admin" : "Organisateur"}
        </span>
      )}
      <span aria-hidden="true">·</span>
      <time dateTime={post.date_creation} title={fullDate(post.date_creation)}>
        {timeAgo(post.date_creation)}
      </time>
    </p>
  );
}

/** Copie le lien de la publication ; « Lien copié » pendant 2 s. */
export function ShareButton({ post }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${window.location.origin}/communaute/publications/${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Presse-papiers indisponible (contexte non sécurisé) : rien à faire.
    }
  }

  return (
    <button type="button" className="post-action" onClick={share}>
      {copied ? <CheckIcon /> : <ShareIcon />}
      <span aria-live="polite">{copied ? "Lien copié" : "Partager"}</span>
    </button>
  );
}

/** Publication dans un fil : vote, méta, titre (lien), extrait, actions. */
export default function PostCard({ post, showCommunity = true }) {
  const url = `/communaute/publications/${post.id}`;
  const image = post.evenement_detail?.image_url;
  return (
    <article className="post-card">
      <div className="post-card__vote">
        <VoteControl
          score={post.score}
          myVote={post.mon_vote}
          label={`la publication « ${post.titre} »`}
          onVote={(valeur) => voterPublication(post.id, valeur)}
        />
      </div>
      <div className="post-card__main">
        <div className="post-card__body">
          <PostMeta post={post} showCommunity={showCommunity} />
          <h2 className="post-card__title">
            <Link to={url}>{post.titre}</Link>
          </h2>
          {post.contenu && (
            <p className="post-card__excerpt">{excerpt(post.contenu)}</p>
          )}
          <LinkedEvent event={post.evenement_detail} />
        </div>
        {image && (
          <Link className="post-card__thumb" to={url} tabIndex={-1} aria-hidden="true">
            <img src={image} alt="" loading="lazy" />
          </Link>
        )}
        <div className="post-card__actions">
          <Link className="post-action" to={`${url}#commentaires`}>
            <ChatIcon />
            {plural(post.nb_commentaires, "commentaire")}
            <span className="visually-hidden"> sur « {post.titre} »</span>
          </Link>
          <ShareButton post={post} />
        </div>
      </div>
    </article>
  );
}
