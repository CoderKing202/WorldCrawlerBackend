const express = require("express");
const router = express.Router();
const multer = require("multer");
const upload = multer({ dest: "uploads/" });
const { uploadFile } = require("../config/googleDrive.js");
const Post = require("../modals/Posts.js");
const fs = require("fs");
const { json } = require("stream/consumers");
const Like = require("../modals/Likes.js");
const Comment = require("../modals/Comments.js");
const User = require("../modals/Users.js");
const Notification = require("../modals/Notifications.js");

router.post(
  "/uploadContent",
  upload.single("uploadContent"),
  async (req, res) => {
    const userId = req.session.userId;
    const { caption, mediaType, postType } = req.body;
    if (req.file === undefined) {
      return res.json({
        success: false,
        message: "Please send content to be uploaded",
      });
    }
    if (caption === "" || mediaType === "" || postType === "") {
      fs.unlinkSync(req.file.path);
      return res.json({
        success: false,
        message: "Please fill the parameters properly",
      });
    }
    if (
      caption === undefined ||
      mediaType === undefined ||
      postType === undefined
    ) {
      fs.unlinkSync(req.file.path);
      return res.json({
        success: false,
        message: "Please send the parameters",
      });
    }

    try {
      const fileId = await uploadFile(
        req.file.path,
        req.file.originalname,
        req.file.mimetype,
        "1u_YQ-W2JLx0XkjhLQjL10J7sPQIaQfgJ",
      );
      const post = new Post({
        author: userId,
        caption,
        mediaUrl: `${process.env.VITE_API}/media/${mediaType}/${fileId}`,
        mediaType,
        postType,
      });
      await post.save();
      fs.unlinkSync(req.file.path);
    } catch (e) {
      fs.unlinkSync(req.file.path);
      return res.json({
        success: false,
        error: e,
      });
    }
    res.status(200).json({
      success: true,
      message: "Content Uploaded Successfully",
    });
  },
);
router.get("/getContentsDetails/:postType/:username", async (req, res) => {
  let userId = req.session.userId;
  let isLoggedOut = false;
  const { postType, username } = req.params;
  // console.log(postType, username);
  let page = Math.max(1, req.query.page || 1);
  const limit = 8;
  // console.log(page);
  let contentDetails;
  try {
    if (!userId) {
      page = 1;
      isLoggedOut = true;
    }
    const user = await User.findOne({
      username,
    });

    // console.log(page);
    contentDetails = await Post.find({
      postType,
      author: user._id,
    })
      .sort({ _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    // console.log(contentDetails);
    contentDetails = contentDetails.map((detail) => {
      return {
        mediaUrl: detail.mediaUrl,
        caption: detail.caption,
      };
    });

    if (isLoggedOut) {
      res.status(200).json({
        success: true,
        contentDetails,
        isLoggedOut: contentDetails.length === limit, // temporarily making loggedOut false if the intitial content does not exceed the limit of 8 as we want that no login button shown when the intitial content is less than the limit
        hasMore: false,
      });
    } else {
      res.status(200).json({
        success: true,
        contentDetails,
        hasMore: contentDetails.length === limit,
        isLoggedOut,
      });
    }
    // }
    //  else {

    //   return res.status(401).json({
    //     success: false,
    //     message: "please Login first",
    //   });
    // }
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message,
    });
  }
});

router.post("/likeContent", async (req, res) => {
  const { userId, username } = req.session;

  if (!userId) {
    return res.status(401).json({
      success: false,
    });
  }
  console.log(req.body);
  const { src } = req.body;
  try {
    const post = await Post.findOne({
      mediaUrl: src,
    }).populate("author");
    if (!post) {
      return res.status(404).json({
        success: false,
      });
    }
    const newLike = new Like({
      post: post._id,
      user: userId,
    });
    await newLike.save();
    const notification = new Notification({
      recipient: post.author._id,
      sender: userId,
      type: "like",
      post: post._id,
      message: `${username} liked\u2764\uFE0F your ${post.postType}`,
    });
    let newNotification = await notification.save();
    newNotification = await newNotification.populate({
      path: "post",
      select: "mediaUrl",
      populate: {
        path: "author",
        select: "username",
      },
    }) 
    const io = req.app.get("io");
    const connectedUsers = req.app.get("connectedUsers");
    console.log(connectedUsers)
    const receiverSocketId = connectedUsers.get(post.author._id.toString());
    console.log(receiverSocketId)
    if (receiverSocketId) {
      io.to(receiverSocketId).emit("addNotification", {
        newNotification,
      });
    }
    res.status(200).json({
      success: true,
    });
  } catch (e) {
    console.log(e);
    res.json({
      success: false,
    });
  }
});
router.post("/unLikeContent", async (req, res) => {
  const userId = req.session.userId;
  if (!userId) {
    return res.status(401).json({
      success: false,
    });
  }
  console.log(req.body);
  const { src } = req.body;
  try {
    const post = await Post.findOne({
      mediaUrl: src,
    }).populate("author");
    if (!post) {
      return res.status(404).json({
        success: false,
      });
    }
    await Like.deleteOne({
      post: post._id,
      user: userId,
    });
    const deletedNotification =  await Notification.findOneAndDelete({
      post: post._id,
      recipient: post.author._id,
      type: "like",
    });
    const io = req.app.get("io");
    const connectedUsers = req.app.get("connectedUsers");
    const receiverSocketId = connectedUsers.get(post.author._id.toString());
    io.to(receiverSocketId).emit("deleteNotification",{
      deletedNotification
    });
    res.status(200).json({
      success: true,
    });
  } catch (e) {
    console.log(e);
    res.status(500).json({
      success: false,
    });
  }
});

router.get("/likeStatus", async (req, res) => {
  const userId = req.session.userId;
  if (!userId) {
    return res.status(401).json({
      success: false,
    });
  }
  const { src } = req.query;
  try {
    const post = await Post.findOne({
      mediaUrl: src,
    });
    if (!post) {
      return res.status(404).json({
        success: false,
      });
    }
    const like = await Like.findOne({
      post: post._id,
      user: userId,
    });
    if (like) {
      return res.json({ success: true, liked: true });
    } else {
      return res.json({ success: true, liked: false });
    }
  } catch (e) {
    res.status(500).json({
      success: false,
    });
  }
});

router.post("/comment", async (req, res) => {
  const { userId, username } = req.session;

  const { text, postContentUrl } = req.body;
  const user = await User.findOne({
    _id: userId,
  });
  if (!user) {
    return res.status(401).json({
      success: false,
    });
  }
  try {
    const post = await Post.findOne({
      mediaUrl: postContentUrl,
    }).populate("author", "username profileImage");

    if (!post) {
      return res.status(500).json({
        success: false,
      });
    }
    console.log(post);
    const newComment = new Comment({
      post: post._id,
      author: userId,
      text,
    });

    const savedNewComment = await newComment.save();
    if (!savedNewComment) {
      return res.status(500).json({
        success: false,
      });
    }
    let notification = new Notification({
      recipient: post.author._id,
      sender: userId,
      type: "like",
      post: post._id,
      message: `${username} commented\u{1F4AC} '${text}' on your ${post.postType}`,
    });
    let newNotification = await notification.save()
    newNotification = await newNotification.populate({
      path: "post",
      select: "mediaUrl",
      populate: {
        path: "author",
        select: "username",
      },
    });
    const io = req.app.get("io");
    const connectedUsers = req.app.get("connectedUsers");
    console.log(connectedUsers)
    const receiverSocketId = connectedUsers.get(post.author._id.toString());
    console.log(receiverSocketId)
    if (receiverSocketId) {
      io.to(receiverSocketId).emit("addNotification", {
        newNotification,
      });
    }
    res.json({
      success: true,
      text,
      user: {
        username: user.username,
        profileImageUrl: user.profileImage,
      },
      id: savedNewComment._id,
    });
  } catch (e) {
    console.log(e);
    return res.status(500).json({
      success: false,
      error: e,
    });
  }
});

router.get("/getComments", async (req, res) => {
  const userId = req.session.userId;
  if (!userId) {
    return res.status(401).json({
      success: false,
    });
  }
  const user = await User.findOne({
    _id: userId,
  });

  const { src } = req.query;
  try {
    const post = await Post.findOne({
      mediaUrl: src,
    });
    if (!post) {
      return res.status(404).json({
        success: false,
      });
    }
    let savedComments = await Comment.find({
      post: post._id,
    }).populate("author", "username profileImage");
    let comments = [];
    savedComments.forEach((comment) => {
      const { text } = comment;
      comments.push({
        username: comment.author.username,
        commentOwnerImage: comment.author.profileImage,
        text,
        id: comment._id,
      });
    });
    if (savedComments.length !== 0) {
      return res.json({ success: true, comments });
    }
  } catch (e) {
    console.log(e);
    res.status(500).json({
      success: false,
    });
  }
});

module.exports = router;
