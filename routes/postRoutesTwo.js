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

const {
  databasecenter,
} = require("googleapis/build/src/apis/databasecenter/index.js");
const { content } = require("googleapis/build/src/apis/content/index.js");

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
    res.status(404).json({
      success: false,
    });
  }
  const mediaUrl = `http://localhost:5000/media/${contentType}/${contentId}`;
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
  const conversations = await Conversation.find({
    "participants.0": userId, // it checks that whether the first element of the participant array  matches the userId of the person who has logged in
  }).populate("participants", "username profileImage");

  if (conversations.length == 0) {
    return res.status(404).json({
      success: false,
      message: "Nobody to share",
    });
  }
  const cleanedConversations = conversations.map((conversation) => {
    return { ...conversation.toObject(), participants: conversation.participants[1] };// making sure we are sending only the receiver object
  });
  
  res.json({
    success: true,
    conversations:cleanedConversations,
  });
});
router.post("/shareContents", async (req, res) => {
  const { userId } = req.session;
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
  const contentLink = `http://localhost:5173/World-Crawler/#/user/${username}/${contentType}/${contentId}`;
  let messages = [];
  for (let conversationId of conversationIds) {
    messages.push({
      conversation: conversationId,
      senderId: userId,
      content: contentLink,
    });
  }
  console.log(messages)
  await Messages.insertMany(messages);
  res.json({
    success: true,
  });
});

module.exports = router;
