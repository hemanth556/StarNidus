const mongoose = require("mongoose");
const { MAX_GROUP_SIZE, findConversation, memberOf, sameId } = require("./conversations");

async function changeGroup(conversationId, actorId, change) {
  return mongoose.connection.transaction(async (session) => {
    const conversation = await findConversation(conversationId, actorId).session(session);
    if (!conversation || conversation.kind !== "group") return { status: 404, message: "Group not found." };
    const actor = memberOf(conversation, actorId);
    if (change.kind !== "leave" && actor.role !== "owner") return { status: 403, message: "Only the group owner can change this group." };

    const notify = conversation.members.map(({ userId }) => String(userId));
    switch (change.kind) {
      case "rename":
        conversation.name = change.name;
        break;
      case "invite": {
        const additions = change.ids.filter((id) => !memberOf(conversation, id));
        if (conversation.members.length + additions.length > MAX_GROUP_SIZE) {
          return { status: 409, message: `A group can have up to ${MAX_GROUP_SIZE} members.` };
        }
        for (const userId of additions) {
          conversation.members.push({ userId, joinedSequence: conversation.messageCount, readSequence: conversation.messageCount });
        }
        notify.push(...additions);
        break;
      }
      case "remove":
        if (sameId(change.memberId, actorId)) return { status: 400, message: "Use Leave group to remove yourself." };
        if (!memberOf(conversation, change.memberId)) return { status: 404, message: "Member not found." };
        conversation.members = conversation.members.filter(({ userId }) => !sameId(userId, change.memberId));
        break;
      case "leave":
        conversation.members = conversation.members.filter(({ userId }) => !sameId(userId, actorId));
        if (actor.role === "owner" && conversation.members.length) conversation.members[0].role = "owner";
        break;
    }
    await conversation.save({ session });
    return { status: 200, notify };
  });
}

module.exports = { changeGroup };
