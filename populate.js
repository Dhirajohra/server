import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const MONGO = process.env.MONGO || "mongodb://127.0.0.1:27017/askconnect";

const connectDB = async () => {
  try {
    await mongoose.connect(MONGO, { useNewUrlParser: true, useUnifiedTopology: true });
    console.log("MongoDB connected for population");
  } catch (err) {
    console.error("MongoDB connection error:", err);
    process.exit(1);
  }
};

// Models
const { Schema } = mongoose;
const userSchema = new Schema({
  username: { type: String, required: true, unique: false },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true }
}, { timestamps: true });
const User = mongoose.model("User", userSchema);

const postSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  content: String
}, { timestamps: true });
const Post = mongoose.model("Post", postSchema);

const questionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  title: String,
  body: String,
  tags: [String]
}, { timestamps: true });
const Question = mongoose.model("Question", questionSchema);

// Demo data
const demoUsers = [
  { username: "Alex Rivera", email: "alex@example.com", password: "password123" },
  { username: "Jessica Kim", email: "jessica@example.com", password: "password123" },
  { username: "David Thompson", email: "david@example.com", password: "password123" },
  { username: "Sarah Johnson", email: "sarah@example.com", password: "password123" },
  { username: "Mike Chen", email: "mike@example.com", password: "password123" },
  { username: "Emma Davis", email: "emma@example.com", password: "password123" }
];

const demoPosts = [
  {
    author: "Alex Rivera",
    content: "Just captured this amazing sunset during my evening hike! Nature never fails to amaze me. The colors were absolutely breathtaking and reminded me why I love photography so much. 📸✨"
  },
  {
    author: "Jessica Kim",
    content: "Perfect start to my Monday morning! Nothing beats a good cup of coffee and a fresh croissant at my favorite local cafe. The aroma alone makes everything better. ☕️"
  },
  {
    author: "David Thompson",
    content: "Just finished reading an incredible book about artificial intelligence and its impact on society. It's fascinating how technology continues to shape our future. Highly recommend it to anyone interested in tech and philosophy! 📚"
  }
];

const demoQuestions = [
  {
    author: "Sarah Johnson",
    title: "What are the best practices for React component optimization in 2024?",
    body: "I'm looking for the latest techniques and best practices for optimizing React components in 2024. What are the most effective strategies?",
    tags: ["react", "optimization", "frontend"]
  },
  {
    author: "Mike Chen",
    title: "How do you handle state management in large-scale applications?",
    body: "What are the recommended approaches for managing state in large-scale React applications? Redux, Context API, or other solutions?",
    tags: ["javascript", "state-management", "architecture"]
  },
  {
    author: "Emma Davis",
    title: "What's the difference between SQL and NoSQL databases for modern apps?",
    body: "Can someone explain the key differences between SQL and NoSQL databases and when to use each for modern web applications?",
    tags: ["database", "sql", "nosql"]
  }
];

const populateDB = async () => {
  try {
    // Clear existing data
    await User.deleteMany({});
    await Post.deleteMany({});
    await Question.deleteMany({});

    // Create users
    const hashedUsers = await Promise.all(
      demoUsers.map(async (user) => {
        const hashedPassword = await bcrypt.hash(user.password, 10);
        return { ...user, password: hashedPassword };
      })
    );

    const createdUsers = await User.insertMany(hashedUsers);
    console.log("Users created:", createdUsers.length);

    // Create a map of author name to user ID
    const userMap = {};
    createdUsers.forEach(user => {
      userMap[user.username] = user._id;
    });

    // Create posts
    const postsToCreate = demoPosts.map(post => ({
      userId: userMap[post.author],
      content: post.content
    }));

    const createdPosts = await Post.insertMany(postsToCreate);
    console.log("Posts created:", createdPosts.length);

    // Create questions
    const questionsToCreate = demoQuestions.map(question => ({
      userId: userMap[question.author],
      title: question.title,
      body: question.body,
      tags: question.tags
    }));

    const createdQuestions = await Question.insertMany(questionsToCreate);
    console.log("Questions created:", createdQuestions.length);

    console.log("Database populated successfully!");
  } catch (error) {
    console.error("Error populating database:", error);
  } finally {
    mongoose.connection.close();
  }
};

connectDB().then(() => {
  populateDB();
});
