/** Liste à plat (champ parent) → arbre { ...commentaire, replies }. */
export function buildTree(comments) {
  const byId = new Map(comments.map((item) => [item.id, { ...item, replies: [] }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = node.parent ? byId.get(node.parent) : null;
    (parent ? parent.replies : roots).push(node);
  }
  return roots;
}
