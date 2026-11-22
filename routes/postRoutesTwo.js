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

router.get("/getContentDetail", async (req,res) => {
  const { contentId, contentType, username } = req.query;
  // console.log(contentId, contentType, username)
  console.log("Hello")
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
    author:user._id
  });
  if (!post) {
    res.status(404).json({
      success: false,
      message:"Post not found"
    });
  }
  res.json({
    success: true,
    post,
  });
});

module.exports = router;
