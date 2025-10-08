# Server for Ask & Connect

This is a minimal Express + Mongoose server to run locally.

Install dependencies:
```
cd server
npm install
```

Run server:
```
MONGO="mongodb://127.0.0.1:27017/askconnect" npm start
```

APIs:
- POST /api/signup { username, email, password }
- POST /api/login { email, password }
- GET /api/posts
- POST /api/posts { userId, content }
- GET /api/questions
- POST /api/questions { userId, title, body, tags }

