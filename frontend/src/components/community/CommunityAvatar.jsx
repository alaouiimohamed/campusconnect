import { communityVariant } from "./format";

/**
 * Pastille d'une communauté : initiale du nom sur une couleur de la charte.
 * `size` : "sm" (méta d'une publication), "md" (listes), "xl" (bannière).
 */
export default function CommunityAvatar({ community, size = "md" }) {
  return (
    <span
      className={`community-avatar community-avatar--${size} community-avatar--${communityVariant(community.slug ?? community.communaute)}`}
      aria-hidden="true"
    >
      {(community.nom ?? community.communaute_nom ?? "?")[0]?.toUpperCase()}
    </span>
  );
}
