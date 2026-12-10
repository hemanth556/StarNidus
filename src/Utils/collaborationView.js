const PAGE_SIZE = 20;

function getCollaborationPage(query) {
  const page = Number(query.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) return null;
  return { page, offset };
}

function formatRole({ _id, title, responsibilities, skills, capacity, filled, closed }) {
  return {
    roleId: _id, title, responsibilities, skills, capacity, filled, closed,
    status: closed ? "closed" : filled >= capacity ? "filled" : "open",
  };
}

function formatOpening(opening, saved = false) {
  const { _id, authorId, projectId, title, description, roles } = opening;
  const linked = projectId?.title && String(projectId.authorId) === String(authorId?._id);
  return {
    postId: _id,
    ownerId: authorId?._id,
    authorPhotoUrl: authorId?.photoUrl ?? null,
    authorName: [authorId?.firstName, authorId?.lastName].filter(Boolean).join(" ") || null,
    title,
    description,
    excerpt: description.length > 220 ? `${description.slice(0, 217).trimEnd()}...` : description,
    roles: roles.map(formatRole),
    tags: [...new Set(roles.flatMap((role) => role.skills ?? []))].slice(0, 6),
    photos: linked ? projectId.screenshots ?? [] : [],
    project: linked ? { projectId: projectId._id, title: projectId.title } : null,
    saved,
  };
}

const openingPopulation = [
  { path: "authorId", select: "firstName lastName photoUrl" },
  { path: "projectId", match: { status: "published" }, select: "title authorId screenshots" },
];

module.exports = { PAGE_SIZE, getCollaborationPage, formatRole, formatOpening, openingPopulation };
