const express = require("express");
const router = express.Router();
const User = require("../modals/Users.js");
const Conversation = require("../modals/Conversations.js");
const Messages = require("../modals/Messages.js");
const multer = require("multer");
const upload = multer({ dest: "uploads/" });
const bcrypt = require("bcrypt");
const { deleteFile } = require("../config/googleDrive.js");
const { uploadFile } = require("../config/googleDrive.js");
const Notification = require("../modals/Notifications.js");
const fs = require("fs");
const mongoose = require("mongoose");
const path = require("path");

router.get("/suggestion/:letters", async (req, res) => {
  //console.log(req.params.letters);
  const letters = req.params.letters;
  const users = await User.find({
    username: { $regex: `^${letters}`, $options: "i" },
  });
  let userList = [];
  for (let user of users) {
    let { username } = user;
    userList.push(username);
  }

  //console.log(users);
  res.json({
    success: true,
    userList,
  });
});

router.get("/messages/:username", async (req, res) => {
  const senderId = req.session.userId;
  // //console.log(senderId);
  const { username } = req.params;
  const receiver = await User.findOne({
    username,
  });
  const receiverId = receiver._id;
  const conversation = await Conversation.findOne({
    participants: { $all: [senderId, receiverId] },
  });
  if (!conversation) {
    return res.status(200).json({
      messages: [],
    });
  }
  const conversationId = conversation._id;
  const messages = await Messages.find({
    conversation: conversationId,
  })
    .sort({
      createdAt: 1,
    })
    .lean();

  for (let message of messages) {
    message.isMine = req.session.userId === message.senderId.toString();
  }
  // //console.log(messages);
  res.status(200).json({
    messages,
  });
});

router.post("/message", async (req, res) => {
  const senderId = req.session.userId;
  const senderName = req.session.username
  //console.log(senderId);
  //console.log(req.body.username);
  const { username, message } = req.body;
  //console.log(message);

  const receiver = await User.findOne({
    username,
  });
  const receiverId = receiver._id;

  //console.log(receiverId);
  let conversation = await Conversation.findOneAndUpdate(
    {
      participants: {
        $all: [senderId, receiverId],
      },
    },
    {
      $set: {
        unreadMessageExists: true,
      },
    },
    {
      new: true,
    },
  );
  if (!conversation) {
    conversation = await Conversation.create({
      participants: [senderId, receiverId],
      unreadMessageExists: true,
    });
  }
  let conversationId = conversation._id;
  const newMessage = await Messages.create({
    conversation: conversationId,
    senderId,
    content: message,
  });

  const io = req.app.get("io");
  const connectedUsers = req.app.get("connectedUsers");
  const receiverSocketId = connectedUsers.get(receiverId.toString());
  if (receiverSocketId) {
    io.to(receiverSocketId).emit("newMessage", {
      ...newMessage.toObject(),
      isMine: false,
    });
    io.to(receiverSocketId).emit("unreadMessage", {
      newMessage,
      senderName
    });
    io.to(receiverSocketId).emit("unreadMessageinConvo", {
      newMessage,
      senderName,
    });
  }
  console.log("text");
  res.status(201).json({
    message: newMessage,
  });
});

router.post("/readMessage", async (req, res) => {
  const { userId } = req.session;
  const { message } = req.body;
  if (!userId) {
    return res.status(401).json({
      success: false,
    });
  }
  const updatedMessage = await Messages.findOneAndUpdate(
    {
      _id: message._id,
    },
    {
      $set: { isRead: true },
    },
  );
  console.log("success")
  res.json({
    success: true,
  });
});

router.get("/getUnseenConversations", async (req, res) => {
  const { userId } = req.session;
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "user is not logged in",
    });
  }
  const unseenConversations = await Conversation.find({
    participants: userId,
  });
  const unseenConversationsIds = unseenConversations.map(
    (unseenConversation) => {
      return unseenConversation._id;
    },
  );
  const unseenMessageFromEachConvo = await Messages.aggregate([
    {
      $match: {
        conversation: { $in: unseenConversationsIds },
        senderId: { $ne: new mongoose.Types.ObjectId(userId) },
        isRead: false,
      },
    },
    {
      $group: {
        _id: "$senderId",
        message: { $first: "$$ROOT" },
      },
    },
    {
      $replaceRoot: {
        newRoot: "$message",
      },
    },
  ]);
  // console.log(unseenMessageFromEachConvo);
  res.json({
    success: true,
    unseenMessageFromEachConvo,
  });
});

router.get("/conversations", async (req, res) => {
  try {
    const userId = req.session.userId;

    // 1. Get all conversations of current user
    const conversations = await Conversation.find({
      participants: userId,
    });

    const conversationsIds = conversations.map(
      (conversation) => conversation._id,
    );

    // 2. Find conversations containing unread messages
    const unreadConversations = await Messages.aggregate([
      {
        $match: {
          conversation: { $in: conversationsIds },
          senderId: { $ne: new mongoose.Types.ObjectId(userId) },
          isRead: false,
        },
      },
      {
        $sort: { createdAt: -1 },
      },
      {
        $group: {
          _id: "$conversation",
          latestUnreadMessageDate: { $first: "$createdAt" },
        },
      },
      {
        $sort: { latestUnreadMessageDate: -1 },
      },
      {
        $lookup: {
          from: "conversations",
          localField: "_id",
          foreignField: "_id",
          as: "conversation",
        },
      },
      {
        $unwind: "$conversation",
      },
      {
        $replaceRoot: {
          newRoot: "$conversation",
        },
      },
    ]);

    // 3. Get unread conversation IDs
    const unreadConversationsIds = new Set(
      unreadConversations.map((conversation) => conversation._id.toString()),
    );

    // 4. Get conversations without unread messages
    const leftOverConversations = conversations.filter(
      (conversation) =>
        !unreadConversationsIds.has(conversation._id.toString()),
    );
console.log(leftOverConversations);
    // 5. Extract receiver IDs from unread conversations
    const unreadReceiversIds = unreadConversations.map((conversation) =>
      conversation.participants.find(
        (id) => id.toString() !== userId.toString(),
      ),
    );

    // 6. Extract receiver IDs from remaining conversations
    const leftOverReceiversIds = leftOverConversations.map((conversation) =>
      conversation.participants.find(
        (id) => id.toString() !== userId.toString(),
      ),
    );

    // 7. Fetch receiver users
    const unreadConversationReceivers = await User.find({
      _id: { $in: unreadReceiversIds },
    });

    const leftOverConversationReceivers = await User.find({
      _id: { $in: leftOverReceiversIds },
    });

    // 8. Construct response
    const conversationReceivers = [];

    for (const receiver of unreadConversationReceivers) {
      conversationReceivers.push({
        user: receiver,
        pendingMessages: true,
      });
    }

    for (const receiver of leftOverConversationReceivers) {
      conversationReceivers.push({
        user: receiver,
        pendingMessages: false,
      });
    }
    // console.log(conversationReceivers);
    // 9. Send response
    res.json({
      success: true,
      receivers: conversationReceivers,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Something went wrong",
    });
  }
});

router.post(
  "/updateProfile",
  upload.single("updatedProfileImageFile"),
  async (req, res) => {
    let userId = req.session.userId;
    // console.log(userId);
    let { email, password, username, profileImage, bio } = req.body;
    const fields = ["email", "password", "username", "profileImage", "bio"];
    // console.log(email);
    let updateFields = [];
    const updatedData = {};
    try {
      const error = { type: "none", key: "none" };
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      for (const key of fields) {
        if (req.body[key] === null || req.body[key] === undefined) {
          continue;
        } else {
          updateFields.push(key);
        }

        if (typeof req.body[key] === "string" && req.body[key].trim() === "") {
          error.type = "empty";
          error.key = key;
          break;
        }

        if (
          (typeof req.body[key] !== "string" ||
            !emailRegex.test(req.body[key])) &&
          key === "email"
        ) {
          error.type = "noemail";
          error.key = "email";
          break;
        }
      }
      // console.log(updateFields);
      if (updateFields.length === 0) {
        error.type = "noUpdateField";
      }
      if (error.type !== "none") {
        res.status(401).json({
          success: false,
          error: error,
        });
        return;
      }
      if (updateFields.includes("password")) {
        const passwordHash = await bcrypt.hash(
          password,
          10,
        ); /* hashing the password for security */
        updateFields = updateFields.filter((field) => {
          return field != "password";
        });
        updatedData["passwordHash"] = passwordHash;
      }
      // FYI passwordHash may not be present in the updateField so beware
      if (updateFields.includes("profileImage")) {
        let fileId;
        if (
          profileImage ===
          `${process.env.VITE_SITE_URL}/World-Crawler/defaultUserImage.jpg`
        ) {
          // console.log(req.file.path);
          fileId = await uploadFile(
            req.file.path,
            req.file.originalname,
            req.file.mimetype,
            "1oaI3uaRuk-e2j860JtotnupW394RzdZb",
          );
          // console.log(fileId);
        } else {
          let imageNamesSplitArray = profileImage.split("/");
          let imageId = imageNamesSplitArray[imageNamesSplitArray.length - 1];
          await deleteFile(imageId);
          fileId = await uploadFile(
            req.file.path,
            req.file.originalname,
            req.file.mimetype,
            "1oaI3uaRuk-e2j860JtotnupW394RzdZb",
          );
        }
        profileImage = `${process.env.VITE_API}/media/image/${fileId}`;
        fs.unlinkSync(req.file.path);
        updateFields = updateFields.filter((field) => {
          return field != "profileImage";
        });
        // console.log(profileImage);
        updatedData["profileImage"] = profileImage;
      }
      //console.log(profileImage);
      for (let key of updateFields) {
        updatedData[key] = req.body[key];
      }
      // console.log("email", updatedData);
      await User.findByIdAndUpdate(userId, {
        ...updatedData,
      });
    } catch (e) {
      console.log(e);
      return res.json({ success: false, error: e });
    }
    // const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET);

    res.status(200).json({
      success: true,
      info: "Updated Successfully",
    });
  },
);

router.get("/getNotification", async (req, res) => {
  const { userId } = req.session;
  const notifications = await Notification.find({
    recipient: userId,
  })
    .sort({
      expiresAt: 1,
      _id: -1,
    })
    .populate({
      path: "post",
      select: "mediaUrl",
      populate: {
        path: "author",
        select: "username",
      },
    })
    .populate("sender", "username");
  // console.log(notifications);
  if (!notifications) {
    res.status(404).json({
      success: false,
    });
  }
  res.json({
    success: true,
    notifications,
  });
});

router.get("/read", async (req, res) => {
  const { userId } = req.session;
  const { notificationId } = req.query;
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "user is not logged in",
    });
  }
  await Notification.findByIdAndUpdate(notificationId, {
    $set: {
      isRead: true,
      expiresAt: new Date() + 24 * 60 * 60 * 1000,
    },
  });
  const notifications = await Notification.find({
    recipient: userId,
  });
  res.json({
    success: true,
    notifications,
  });
});

module.exports = router;
