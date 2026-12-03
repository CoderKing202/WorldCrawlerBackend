require("dotenv").config(); /* make the environment variables available*/
const bcrypt = require("bcrypt");
const express = require("express");
const router = express.Router();
const User = require("../modals/Users.js");
const multer = require("multer");
const { uploadFile } = require("../config/googleDrive.js");
const fs = require("fs");
const upload = multer({ dest: "uploads/" });
// const jwt = require("jsonwebtoken");
const Follow = require("../modals/Follows.js");
const Posts = require("../modals/Posts.js");
const Notification = require("../modals/Notifications.js");
const Conversation = require("../modals/Conversations.js");
const Messages = require("../modals/Messages.js");

router.post("/signup", upload.single("profileImageFile"), async (req, res) => {
  /* signUp route*/
  let { email, password, userName, profileImage, bio } = req.body;
  const fields = ["email", "password", "userName", "profileImage", "bio"];
  const error = { type: "none", key: "none" };
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const key of fields) {
    if (req.body[key] === null || req.body[key] === undefined) {
      error.type = "missing";
      error.key = key;
      break;
    } else if (req.body[key].trim() === "") {
      error.type = "empty";
      error.key = key;
      break;
    }
    if (!emailRegex.test(req.body[key]) && key === "email") {
      error.type = "noemail";
      error.key = "email";
      break;
    }
  }

  if (error.type !== "none") {
    res.status(401).json({
      success: false,
      error: error,
    });
    return;
  }
  const passwordHash = await bcrypt.hash(
    password,
    10,
  ); /* hashing the password for security */

  if (req.file) {
    const fileId = uploadFile(
      req.file.path,
      req.file.originalname,
      req.file.mimetype,
      "1oaI3uaRuk-e2j860JtotnupW394RzdZb",
    );

    profileImage = `${process.env.VITE_API}/media/image/${fileId}`;
    fs.unlinkSync(req.file.path);
  } else {
    profileImage = `${process.env.VITE_SITE_URL}/World-Crawler/defaultUserImage.jpg`;
  }
  //console.log(profileImage);
  const UserModel = new User({
    username: userName,
    email,
    passwordHash,
    profileImage,
    bio,
  });
  const user = await UserModel.save();

  // const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET);
  req.session.userId = user._id;
  res.status(200).json({
    success: true,
  });
});

router.post("/login", upload.single("profileImageFile"), async (req, res) => {
  let { email, password } = req.body;
  const fields = ["email", "password"];
  const error = { type: "none", key: "none" };
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const key of fields) {
    if (req.body[key] === null || req.body[key] === undefined) {
      error.type = "missing";
      error.key = key;
      break;
    } else if (req.body[key].trim() === "") {
      error.type = "empty";
      error.key = key;
      break;
    }
    if (!emailRegex.test(req.body[key]) && key === "email") {
      error.type = "noemail";
      error.key = "email";
      break;
    }
  }
  if (error.type !== "none") {
    res.status(401).json({
      success: false,
      error: error,
    });
    return;
  }
  const user = await User.findOne({ email });
  if (!user) {
    res.status(401).json({
      success: false,
      error: "Invalid email or password",
    });
    return;
  }
  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    res.status(401).json({
      success: false,
      error: "Invalid email or password",
    });
    return;
  }
  //console.log("Hello");

  req.session.userId = user._id;
  req.session.username = user.username;
  res.status(200).json({
    success: true,
  });
});

router.post("/isLogin", async (req, res) => {
  try {
    // console.log("3. isLogin route reached");
    const userId = req.session.userId;
    // console.log(userId);
    const user = await User.findOne({
      _id: userId,
    });
    // console.log(user);
    let isLogin = false;
    if (userId) {
      isLogin = true;
    } else {
      isLogin = false;
      return res.status(200).json({
        isLogin,
      });
    }
    //console.log("isLogin",isLogin);
    res.status(200).json({
      success: true,
      isLogin,
      username: user.username,
    });
  } catch (e) {
    console.log(e);
  }
});

router.post("/logout", async (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({
        success: false,
      });
    }
    res.clearCookie("worldcrawler.sid");
    res.status(200).json({
      success: true,
    });
  });
});
router.get("/getUser", async (req, res) => {
  const userId = req.session.userId;
  const user = await User.findOne({
    _id: userId,
  });
  // console.log("Hello");
  if (!user) {
    return res.json({
      success: false,
    });
  }
  const { passwordHash, ...remainingUserProperties } = user.toObject();
  res.json({
    success: true,
    user: remainingUserProperties,
  });
});

router.post("/follow", async (req, res) => {
  const { userId } = req.session;
  const loggedInUsername = req.session.username;
  console.log(userId);
  const { username } = req.body;
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "User could not be authenticated",
    });
  }
  const user = await User.findOne({
    username,
  });
  const follow = new Follow({
    follower: userId,
    following: user._id,
  });
  await follow.save();
  const notification = new Notification({
    recipient: user._id,
    sender: userId,
    type: "follow",
    message: `${loggedInUsername} start following you`,
  });
  let newNotification = await notification.save();
  newNotification = await newNotification.populate("sender");

  const io = req.app.get("io");
  const connectedUsers = req.app.get("connectedUsers");
  console.log(connectedUsers);
  const receiverSocketId = connectedUsers.get(user._id.toString());
  console.log(receiverSocketId);
  if (receiverSocketId) {
    io.to(receiverSocketId).emit("addNotification", {
      newNotification,
    });
  }
  res.json({
    success: true,
  });
});

router.post("/unFollow", async (req, res) => {
  const userId = req.session.userId;
  const { username } = req.body;
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "User could not be authenticated",
    });
  }
  const user = await User.findOne({
    username,
  });
  await Follow.deleteOne({ following: user._id });
  const deletedNotification = await Notification.findOneAndDelete({
    recipient: user._id,
    type: "follow",
  });
  const io = req.app.get("io");
  const connectedUsers = req.app.get("connectedUsers");
  const receiverSocketId = connectedUsers.get(user._id.toString());
  io.to(receiverSocketId).emit("deleteNotification", {
    deletedNotification,
  });
  res.json({
    success: true,
  });
});

router.get("/getFollowers", async (req, res) => {
  const { username } = req.query;
  console.log(username);
  const user = await User.findOne({ username });
  console.log(user);
  if (!user) {
    return res.json({
      success: false,
      message: "User not Found",
    });
  }
  const followers = await Follow.find({
    following: user._id,
  }).populate("follower", "username profileImage");
  console.log(followers, "Jatin");
  res.json({
    success: true,
    followersList: followers,
  });
});
router.get("/getFollowing", async (req, res) => {
  const { username } = req.query;
  console.log(username);
  const user = await User.findOne({ username });
  console.log(user);
  if (!user) {
    return res.json({
      success: false,
      message: "User not Found",
    });
  }
  const following = await Follow.find({
    follower: user._id,
  }).populate("following", "username profileImage");
  res.json({
    success: true,
    followingList: following,
  });
});
router.get("/:username", async (req, res) => {
  const userName = req.params.username;
  const userId = req.session.userId;
  // console.log(req.session.userId, "Hello");
  let user = await User.findOne({
    username: userName,
  });
  // const requestId = Math.random();

  // console.log(requestId, "First:", userId);

  // Your existing code

  // console.log(requestId, "Second:", userId);
  // user = user.
  if (user) {
    const { username, email, profileImage, bio, _id } = user;
    const no_of_followers = await Follow.countDocuments({
      following: _id,
    });
    const no_of_following = await Follow.countDocuments({
      follower: _id,
    });
    const no_of_reels = await Posts.countDocuments({
      author: _id,
      postType: "reel",
    });
    const no_of_posts = await Posts.countDocuments({
      author: _id,
      postType: "post",
    });
    const following = await Follow.countDocuments({
      following: user._id,
    });
    console.log(following);
    let isFollowing = following != 0 ? true : false;
    // console.log(isFollowing, userId);
    isFollowing = userId ? isFollowing : false;
    //console.log(no_of_reels);
    let userDetails = {
      username,
      email,
      profileImage,
      bio,
      no_of_followers,
      no_of_following,
      userId: _id,
      no_of_reels,
      no_of_posts,
      isFollowing,
    };
    res.json({
      success: true,
      user: userDetails,
    });
  } else {
    res.status(404).json({
      success: false,
    });
  }
});

router.post("/readConversation", async (req, res) => {
  const { username } = req.body;
  const { userId } = req.session;
  try {
    const receiver = await User.findOne({
      username,
    });
    if (!receiver) {
      res.status(404).json({
        success: false,
      });
    }
    const conversation = await Conversation.findOne({
      participants: { $all: [userId, receiver._id] },
    });
    if (!conversation) {
      res.status(404).json({
        success: false,
      });
    }
    const result = await Messages.updateMany(
      {
        conversation: conversation._id,
        senderId: { $ne: userId },
        isRead: false,
      },
      {
        $set: {
          isRead: true,
        },
      },
    );
    res.json({
      success: true,
    });
  } catch (e) {
    console.log(e);
    res.status(500).json({
      success: false,
    });
  }
});

module.exports = router;
