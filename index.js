import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { createServer } from "http";
import { Server } from "socket.io";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors({
  origin: "http://localhost:8080",
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json());

const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: "http://localhost:8080",
    methods: ["GET", "POST"]
  }
});

const MONGO = process.env.MONGO || "mongodb://127.0.0.1:27017/askconnect";
mongoose.connect(MONGO, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(()=> console.log("MongoDB connected"))
  .catch(err => console.error("MongoDB error", err));

// Models
const { Schema } = mongoose;
const userSchema = new Schema({
  username: { type: String, required: true, unique: false },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true }
},{ timestamps: true });
const User = mongoose.model("User", userSchema);

const postSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  content: String,
  imageUrl: String
},{ timestamps: true });
const Post = mongoose.model("Post", postSchema);

const questionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  title: String,
  body: String,
  tags: [String]
},{ timestamps: true });
const Question = mongoose.model("Question", questionSchema);

const answerSchema = new Schema({
  questionId: { type: Schema.Types.ObjectId, ref: "Question" },
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  body: String
}, { timestamps: true });
const Answer = mongoose.model("Answer", answerSchema);

const notificationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  message: String,
  type: String,
  relatedId: Schema.Types.ObjectId
}, { timestamps: true });
const Notification = mongoose.model("Notification", notificationSchema);

const messageSchema = new Schema({
  from: { type: Schema.Types.ObjectId, ref: "User" },
  to: { type: Schema.Types.ObjectId, ref: "User" },
  content: String
}, { timestamps: true });
const Message = mongoose.model("Message", messageSchema);

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN
  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, process.env.JWT_SECRET || "devsecret", (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user; // { id, email }
    next();
  });
};

// Socket.io connection
io.on('connection', (socket) => {
  console.log('a user connected', socket.id);

  socket.on('join', (userId) => {
    socket.join(userId);
  });

  socket.on('sendMessage', async (data) => {
    const { from, to, content } = data;
    const msg = new Message({ from, to, content });
    await msg.save();
    io.to(to).emit('receiveMessage', msg);
  });

  socket.on('disconnect', () => {
    console.log('user disconnected', socket.id);
  });
});

// Routes
app.post("/api/signup", async (req,res)=>{
  try{
    const { username, email, password } = req.body;
    if(!email || !password) return res.status(400).json({ error: "email and password required" });
    const existing = await User.findOne({ email });
    if(existing) return res.status(400).json({ error: "email already exists" });
    const hashed = await bcrypt.hash(password, 10);
    const u = new User({ username, email, password: hashed });
    await u.save();
    res.json({ message: "ok", userId: u._id.toString(), username: u.username, email: u.email });
  }catch(e){
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/login", async (req,res)=>{
  try{
    const { email, password } = req.body;
    const u = await User.findOne({ email });
    if(!u) return res.status(400).json({ error: "User not found. Please sign up." });
    const ok = await bcrypt.compare(password, u.password);
    if(!ok) return res.status(400).json({ error: "Invalid password" });
    // simple token (not secure secret)
    const token = jwt.sign({ id: u._id, email: u.email }, process.env.JWT_SECRET || "devsecret", { expiresIn: "7d" });
    res.json({ token, user: { id: u._id.toString(), username: u.username, email: u.email } });
  }catch(e){
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Posts
app.post("/api/posts", authenticateToken, async (req,res)=>{
  try{
    const { content, imageUrl } = req.body;
    const p = new Post({ userId: req.user.id, content, imageUrl });
    await p.save();
    const pop = await Post.findById(p._id).populate("userId","username email");
    io.emit('newPost', pop);
    res.json(pop);
  }catch(e){
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});
// Get all posts
app.get("/api/posts", async (req,res)=>{
  const posts = await Post.find().sort({createdAt:-1}).populate("userId","username email");
  res.json(posts);
});

// Get single post by id
app.get("/api/posts/:id", async (req,res)=>{
  try {
    const post = await Post.findById(req.params.id).populate("userId","username email");
    if (!post) return res.status(404).json({ error: "Post not found" });
    res.json(post);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Update post by id
app.put("/api/posts/:id", authenticateToken, async (req,res)=>{
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: "Post not found" });
    if (post.userId.toString() !== req.user.id) return res.status(403).json({ error: "Unauthorized" });
    const { content, imageUrl } = req.body;
    if (content !== undefined) post.content = content;
    if (imageUrl !== undefined) post.imageUrl = imageUrl;
    await post.save();
    const pop = await Post.findById(post._id).populate("userId","username email");
    res.json(pop);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Delete post by id
app.delete("/api/posts/:id", authenticateToken, async (req,res)=>{
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: "Post not found" });
    if (post.userId.toString() !== req.user.id) return res.status(403).json({ error: "Unauthorized" });
    await post.deleteOne();
    res.json({ message: "Post deleted" });
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Questions
app.post("/api/questions", authenticateToken, async (req,res)=>{
  try{
    const { title, body, tags } = req.body;
    const q = new Question({ userId: req.user.id, title, body, tags: tags || [] });
    await q.save();
    const pop = await Question.findById(q._id).populate("userId","username email");
    io.emit('newQuestion', pop);
    res.json({
      _id: pop._id.toString(),
      userId: {
        _id: pop.userId._id.toString(),
        username: pop.userId.username,
        email: pop.userId.email
      },
      title: pop.title,
      body: pop.body,
      tags: pop.tags,
      createdAt: pop.createdAt,
      updatedAt: pop.updatedAt
    });
  }catch(e){
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});
app.get("/api/questions", async (req,res)=>{
  const qs = await Question.find().sort({createdAt:-1}).populate("userId","username email");
  res.json(qs);
});

// Get single question by id
app.get("/api/questions/:id", async (req,res)=>{
  try {
    const question = await Question.findById(req.params.id).populate("userId","username email");
    if (!question) return res.status(404).json({ error: "Question not found" });
    res.json(question);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Update question by id
app.put("/api/questions/:id", authenticateToken, async (req,res)=>{
  try {
    const question = await Question.findById(req.params.id);
    if (!question) return res.status(404).json({ error: "Question not found" });
    if (question.userId.toString() !== req.user.id) return res.status(403).json({ error: "Unauthorized" });
    const { title, body, tags } = req.body;
    if (title !== undefined) question.title = title;
    if (body !== undefined) question.body = body;
    if (tags !== undefined) question.tags = tags;
    await question.save();
    const pop = await Question.findById(question._id).populate("userId","username email");
    res.json(pop);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Delete question by id
app.delete("/api/questions/:id", authenticateToken, async (req,res)=>{
  try {
    const question = await Question.findById(req.params.id);
    if (!question) return res.status(404).json({ error: "Question not found" });
    if (question.userId.toString() !== req.user.id) return res.status(403).json({ error: "Unauthorized" });
    await question.deleteOne();
    res.json({ message: "Question deleted" });
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Answers
app.post("/api/answers", authenticateToken, async (req,res)=>{
  try{
    const { questionId, body } = req.body;
    const a = new Answer({ questionId, userId: req.user.id, body });
    await a.save();
    const pop = await Answer.findById(a._id).populate("userId","username email");
    const question = await Question.findById(questionId);
    if (question && question.userId.toString() !== req.user.id) {
      const notif = new Notification({ userId: question.userId, message: `New answer to your question: ${question.title}`, type: 'answer', relatedId: a._id });
      await notif.save();
      io.to(question.userId.toString()).emit('notification', notif);
    }
    io.emit('newAnswer', pop);
    res.json(pop);
  }catch(e){
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/questions/:questionId/answers", async (req,res)=>{
  try{
    const { questionId } = req.params;
    const answers = await Answer.find({ questionId }).sort({createdAt:-1}).populate("userId","username email");
    res.json(answers);
  }catch(e){
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Get single answer by id
app.get("/api/answers/:id", async (req,res)=>{
  try {
    const answer = await Answer.findById(req.params.id).populate("userId","username email");
    if (!answer) return res.status(404).json({ error: "Answer not found" });
    res.json(answer);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Update answer by id
app.put("/api/answers/:id", authenticateToken, async (req,res)=>{
  try {
    const answer = await Answer.findById(req.params.id);
    if (!answer) return res.status(404).json({ error: "Answer not found" });
    if (answer.userId.toString() !== req.user.id) return res.status(403).json({ error: "Unauthorized" });
    const { body } = req.body;
    if (body !== undefined) answer.body = body;
    await answer.save();
    const pop = await Answer.findById(answer._id).populate("userId","username email");
    res.json(pop);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Delete answer by id
app.delete("/api/answers/:id", authenticateToken, async (req,res)=>{
  try {
    const answer = await Answer.findById(req.params.id);
    if (!answer) return res.status(404).json({ error: "Answer not found" });
    if (answer.userId.toString() !== req.user.id) return res.status(403).json({ error: "Unauthorized" });
    await answer.deleteOne();
    res.json({ message: "Answer deleted" });
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// User profile
app.get("/api/users/:id", async (req,res)=>{
  try {
    const user = await User.findById(req.params.id).select("username email createdAt");
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Notifications
app.get("/api/notifications/:userId", async (req,res)=>{
  try {
    const notifications = await Notification.find({ userId: req.params.userId }).sort({createdAt:-1});
    res.json(notifications);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Messages
app.get("/api/messages/:userId", async (req,res)=>{
  try {
    const messages = await Message.find({ $or: [{from: req.params.userId}, {to: req.params.userId}] }).sort({createdAt:-1}).populate("from to", "username");
    res.json(messages);
  } catch(e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/messages", authenticateToken, async (req,res)=>{
  try{
    const { to, content } = req.body;
    const msg = new Message({ from: req.user.id, to, content });
    await msg.save();
    const pop = await Message.findById(msg._id).populate("from to", "username");
    io.to(to).emit('receiveMessage', pop);
    res.json(pop);
  }catch(e){
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 5001;
server.listen(PORT, ()=> console.log("Server running on", PORT));
