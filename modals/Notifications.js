const mongoose = require("mongoose");
const notificationSchema = mongoose.Schema(
  {
    recipient: { type: mongoose.Types.ObjectId, ref: "User", required: true },
    sender: { type: mongoose.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["like", "comment", "follow", "share"] },
    post: { type: mongoose.Types.ObjectId, ref: "Post" },
    message: { type: String, required: true },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const notificationModel = mongoose.model("Notification", notificationSchema);
module.exports = notificationModel;
