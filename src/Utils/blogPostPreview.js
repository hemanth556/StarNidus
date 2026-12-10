const maxExcerptLength = 220;

function* descendants(node) {
  yield node;
  for (const child of node.children ?? []) yield* descendants(child);
}

function publicPhotoUrl(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  return url && ["https:", "http:"].includes(url.protocol) ? url.href : null;
}

function plainText(node) {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (node.type === "break") return " ";
  return (node.children ?? []).map(plainText).join("");
}

function makeExcerpt(nodes) {
  const passages = (type) => nodes
    .filter((node) => node.type === type)
    .map((node) => plainText(node).replace(/\s+/gu, " ").trim())
    .filter(Boolean)
    .join(" ");
  const text = passages("paragraph") || passages("heading");

  if (text.length <= maxExcerptLength) return text;
  const start = text.slice(0, maxExcerptLength);
  const excerpt = start.replace(/\s+\S*$/u, "");
  return `${excerpt || start}…`;
}

function makePhotos(nodes) {
  const definitions = new Map();
  for (const node of nodes) {
    if (node.type === "definition" && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    }
  }

  return nodes.flatMap((node) => {
    if (node.type !== "image" && node.type !== "imageReference") return [];
    const url = publicPhotoUrl(node.url ?? definitions.get(node.identifier));
    return url ? [{ url, alt: node.alt ?? "" }] : [];
  });
}

async function addBlogPostPreviews(posts) {
  const { fromMarkdown } = await import("mdast-util-from-markdown");

  return posts.map(({ body, ...post }) => {
    const nodes = [...descendants(fromMarkdown(body ?? ""))];
    return { ...post, excerpt: makeExcerpt(nodes), photos: makePhotos(nodes) };
  });
}

function formatBlogPost({ _id, authorId, ...details }) {
  return {
    ...details,
    postId: _id,
    authorId: authorId?._id ?? null,
    authorPhotoUrl: authorId?.photoUrl ?? null,
    authorName: authorId ? [authorId.firstName, authorId.lastName].filter(Boolean).join(" ") : null,
  };
}

module.exports = { addBlogPostPreviews, formatBlogPost };
