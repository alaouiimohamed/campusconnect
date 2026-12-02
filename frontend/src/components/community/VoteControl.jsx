import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { loginPathFor } from "../../auth/returnPath";
import { useAuth } from "../../auth/useAuth";
import { ArrowDownIcon, ArrowUpIcon } from "../icons";

/**
 * Vote pour / contre (façon Reddit), mis à jour tout de suite puis confirmé
 * par l'API. Cliquer à nouveau sur le même vote l'annule. Un visiteur est
 * envoyé vers la connexion.
 * `onVote(valeur)` renvoie une promesse de { score, mon_vote }.
 * `label` : ce qui est voté (« la publication Qui vient ? »), pour les
 * lecteurs d'écran.
 */
export default function VoteControl({ score, myVote, onVote, label, compact = false }) {
  const { status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState({ score, myVote, from: { score, myVote } });
  const [busy, setBusy] = useState(false);

  // Nouvelles valeurs venues du parent (rechargement) : elles l'emportent.
  if (state.from.score !== score || state.from.myVote !== myVote) {
    setState({ score, myVote, from: { score, myVote } });
  }

  async function vote(direction) {
    if (status !== "authenticated") {
      navigate(loginPathFor(`${location.pathname}${location.search}`));
      return;
    }
    if (busy) return;
    const previous = state;
    const valeur = state.myVote === direction ? 0 : direction;
    setState({
      ...state,
      score: state.score - state.myVote + valeur,
      myVote: valeur,
    });
    setBusy(true);
    try {
      const result = await onVote(valeur);
      setState((current) => ({
        ...current,
        score: result.score,
        myVote: result.mon_vote,
      }));
    } catch {
      setState(previous);
    } finally {
      setBusy(false);
    }
  }

  const className = [
    "vote",
    compact && "vote--compact",
    state.myVote === 1 && "vote--up",
    state.myVote === -1 && "vote--down",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className}>
      <button
        type="button"
        className="vote__button vote__button--up"
        aria-pressed={state.myVote === 1}
        aria-label={`Voter pour ${label}`}
        onClick={() => vote(1)}
      >
        <ArrowUpIcon />
      </button>
      <span className="vote__score" aria-live="polite">
        {state.score}
        <span className="visually-hidden"> points</span>
      </span>
      <button
        type="button"
        className="vote__button vote__button--down"
        aria-pressed={state.myVote === -1}
        aria-label={`Voter contre ${label}`}
        onClick={() => vote(-1)}
      >
        <ArrowDownIcon />
      </button>
    </div>
  );
}
