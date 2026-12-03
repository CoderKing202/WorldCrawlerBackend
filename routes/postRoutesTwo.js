const express = require("express");
const router = express.Router();
const multer = require("multer");
const upload = multer({ dest: "uploads/" });
const { uploadFile } = require("../config/googleDrive.js");
const Post = require("../modals/Posts.js");
const fs = require("fs");
const { json } = require("stream/consumers");
const Like = require("../modals/Likes.js");
const User = require("../modals/Users.js");
const Conversation = require("../modals/Conversations.js");
const Messages = require("../modals/Messages.js");
const Notification = require("../modals/Notifications.js");
const {
  databasecenter,
} = require("googleapis/build/src/apis/databasecenter/index.js");
const { content } = require("googleapis/build/src/apis/content/index.js");
const mongoose = require("mongoose");
const { populate } = require("dotenv");
const path = require("path");

router.get("/getHomePosts", async (req, res) => {
  const page = Math.max(1, req.query.page || 1);

  const limit = 5;

  try {
    // console.log(await Post.countDocuments());

    const posts = await Post.find({ postType: "post" })
      .populate("author", "username profileImage")
      .sort({ _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({
      success: true,
      posts,
      hasMore: posts.length === limit,
    });
  } catch (e) {
    res.status(500).json({
      success: false,
    });
  }
});

router.get("/getSearchPagePosts", async (req, res) => {
  const page = Math.max(1, req.query.page || 1);

  const limit = 10;

  try {
    // console.log(await Post.countDocuments());

    const posts = await Post.find()
      .populate("author", "username profileImage")
      .sort({ _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    console.log(posts.length);
    res.json({
      success: true,
      posts,
      hasMore: posts.length === limit,
    });
  } catch (e) {
    res.status(500).json({
      success: false,
    });
  }
});

router.get("/getReels", async (req, res) => {
  const page = Math.max(1, req.query.page || 1);

  const limit = 5;

  try {
    // console.log(await Post.countDocuments());

    const reels = await Post.find({
      postType: "reel",
    })
      .populate("author", "username profileImage")
      .sort({ _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    // console.log(posts)

    res.json({
      success: true,
      reels,
      hasMore: reels.length === limit,
    });
  } catch (e) {
    res.status(500).json({
      success: false,
    });
  }
});

router.get("/getContentDetail", async (req, res) => {
  const { contentId, contentType, username } = req.query;
  console.log(contentId, contentType, username);
  console.log("Hello");
  if (!contentId && (contentType != "image" || contentType != "video")) {
    res.status(400).json({
      success: false,
    });
  }
  const user = await User.findOne({
    username,
  });
  if (!user) {
    return res.status(404).json({
      success: false,
    });
  }

  const mediaUrl = `${process.env.VITE_API}/media/${contentType}/${contentId}`;
  const post = await Post.findOne({
    mediaUrl,
    author: user._id,
  });
  if (!post) {
    res.status(404).json({
      success: false,
      message: "Post not found",
    });
  }
  res.json({
    success: true,
    post,
  });
});

router.get("/getShareList", async (req, res) => {
  const { userId } = req.session;
  console.log(userId);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "user is not logged in",
    });
  }
  let messages = await Messages.aggregate([
    {
      $match: {
        senderId: new mongoose.Types.ObjectId(userId),
      },
    },
    {
      $group: { _id: "$conversation", message: { $first: "$$ROOT" } },
    },
    {
      $replaceRoot: {
        newRoot: "$message",
      },
    },
  ]);
  messages = await Messages.populate(messages, {
    path: "conversation",
    populate: {
      path: "participants",
      select: "username profileImage",
    },
  });

  let conversations = messages.map((message) => {
    return message.conversation;
  });
  // console.log(conversations[0].participants)
  // let conversations = await Conversation.find({
  //   participants: userId, // it checks that whether the participant array contains the userId of the person who has logged in
  // }).populate("participants", "username profileImage");

  if (conversations.length == 0) {
    return res.status(404).json({
      success: false,
      message: "Nobody to share",
    });
  }

  console.log(
    conversations.map((conversation) => {
      return conversation.participants.filter((user) => {
        return user._id != userId;
      })[0];
    }),
  );
  // console.log(conversations)
  const cleanedConversations = conversations.map((conversation, key) => {
    return {
      ...conversation.toObject(),
      participants: conversation.participants.filter((user) => {
        return user._id != userId;
      })[0],
    }; // making sure we are sending only the receiver object
  });
  console.log(cleanedConversations);
  res.json({
    success: true,
    conversations: cleanedConversations,
  });
});
router.post("/shareContents", async (req, res) => {
  try {
    const userId = req.session.userId;
    const loggedInUsername = req.session.username;
    const { conversationIds, contentId, contentType, username } = req.body;
    if (
      !conversationIds ||
      !contentId ||
      !(contentType == "image" || contentType == "video") ||
      !username
    ) {
      return res.status(400).json({
        success: false,
        message: "Please pass the valid parameters",
      });
    }
    const contentLink = `${process.env.VITE_SITE_URL}/World-Crawler/#/user/${username}/${contentType}/${contentId}`;
    let messages = [];
    for (let conversationId of conversationIds) {
      messages.push({
        conversation: conversationId,
        senderId: userId,
        content: contentLink,
      });
    }
    const user = await User.findOne({
      username,
    });
    if (!user) {
      return res.status(404).json({
        success: false,
      });
    }
    const conversations = await Conversation.find({
      _id: conversationIds, // it checks that whether the first element of the participant array  matches the userId of the person who has logged in
    }).populate("participants", "username profileImage");

    if (conversations.length == 0) {
      return res.status(404).json({
        success: false,
        message: "Nobody to share",
      });
    }
    const mediaUrl = `${process.env.VITE_API}/media/${contentType}/${contentId}`;
    const post = await Post.findOne({
      mediaUrl,
      author: user._id,
    });
    if (!post) {
      res.status(404).json({
        success: false,
        message: "Post not found",
      });
    }
    let notifications = [];
    let i = 0;
    for (let conversationId of conversationIds) {
      notifications.push({
        recipient: conversations[i].participants
          .filter((user) => user._id != userId)[0],
        sender: userId,
        type: "share",
        post: post._id,
        message: `${loggedInUsername} shared\u{1F4E4} you a ${post.postType}`,
      });
      i++;
    }
    console.log(notifications);
    let newNotifications = await Notification.insertMany(notifications);
    newNotifications = await Notification.populate(newNotifications, {
      path: "post",
      select: "mediaUrl",
      populate: {
        path: "author",
        select: "username",
      },
    });
    // console.log(messages);
    const io = req.app.get("io");
    const connectedUsers = req.app.get("connectedUsers");
    console.log(connectedUsers);
    const newMessages = await Messages.insertMany(messages);
    conversationIds.forEach((conversationId, key) => {
      const receiverSocketId = connectedUsers.get(
        conversations[key].participants
          .filter((user) => user._id != userId)[0]
          ._id.toString(),
      );
      console.log(receiverSocketId);
      if (receiverSocketId) {
        io.to(receiverSocketId).emit("addNotification", {
          newNotification: newNotifications[key],
        });
        io.to(receiverSocketId).emit("unreadMessage", {
          newMessage: newMessages[key],
        });
      }
    });

    res.json({
      success: true,
    });
  } catch (e) {
    console.log(e);
    res.json({ success: false, error: e });
  }
});

router.get("/activityLikedPosts", async (req, res) => {
  const { userId } = req.session;
  const page = Math.max(1, req.query.page || 1);
  const limit = 10;
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "user is not logged in",
    });
  }
  const likedContents = await Like.find({
    user: userId,
  })
    .populate("post")
    .sort({ id: 1 })
    .skip((page - 1) * limit)
    .limit(limit);
  if (likedContents.length == 0) {
    return res.status(404).json({
      success: false,
      message: "You liked nothing yet",
    });
  }
  const contents = likedContents.map((content) => {
    return content.post;
  }); // making it compatible with the front end of activity as the Activity compoenent reuses some sort of variant of search component
  console.log(contents);
  res.json({
    success: true,
    posts: contents,
    hasMore: contents.length === limit,
  });
});

module.exports = router;
