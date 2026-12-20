# SocialPlanet Backend API

RESTful backend for **SocialPlanet**, a mini social post application built for the **3W Full Stack Internship Assignment** (Task 1).

Users can register with email OTP verification, log in with JWT authentication, create text and/or image posts, browse a paginated public feed, like posts, comment on posts, and delete their own posts — all backed by **strictly two MongoDB collections** (`users` and `posts`).

---

## Tech Stack

- **Runtime:** Node.js `>=18` (ES Modules / `"type": "module"`)
- **Framework:** Express.js
- **Database:** MongoDB with Mongoose
- **Authentication:** JSON Web Tokens (`jsonwebtoken`) & `bcryptjs`
- **Email Verification:** Nodemailer (SMTP 6-digit OTP)
- **Image Uploads:** Multer (memory storage) + Cloudinary (with direct URL / base64 data URI fallback)
- **Config & Security:** `dotenv`, `cors`

---

## Key Features

- **Strictly 2 MongoDB Collections:** Only `users` and `posts` — likes, comments, and email OTP fields are embedded directly inside their respective documents.
- **Email OTP Verification:** 6-digit numeric OTP generated via `crypto.randomInt`, stored as a SHA-256 hash with a 10-minute expiry inside the `users` document. Login is blocked until verified.
- **Strict Production Validation:** Validates name format, username format (`3–30` chars), strong passwords (8+ chars with upper, lower, digit, and special character), and blocks disposable/test email domains (e.g., `example.com`, `mailinator.com`, `tempmail.com`).
- **Render-Safe Image Handling:** Uses `multer.memoryStorage()` (no local disk writes). Streams uploaded images directly to Cloudinary (`socialplanet/posts`) when configured, or falls back to a base64 data URI or direct `imageUrl`.
- **Efficient Paginated Feed:** Indexed on `createdAt: -1` and `authorUsername: 1, createdAt: -1`, supporting pagination, sorting (`latest`, `mostLiked`, `mostCommented`), search, and username filtering. Every post response includes `likesCount` and `commentsCount`.
- **Centralized Error Handling:** Consistent HTTP status codes for Mongoose validation/cast/duplicate-key errors, Multer limits, JWT errors, and unknown routes (`404`).

---

## Project Structure

```text
social-planet-backend/
├── config/
│   ├── cloudinary.js       # Cloudinary setup & in-memory buffer upload helper
│   └── db.js               # MongoDB connection helper
├── controllers/
│   ├── authController.js   # Signup, verify OTP, resend OTP, login, profile
│   └── postController.js   # Feed, create post, toggle like, comment, delete
├── middleware/
│   ├── auth.js             # JWT Bearer token verification middleware
│   ├── errorHandler.js     # 404 & centralized Express error handler
│   └── upload.js           # Multer memoryStorage image upload (5 MB max)
├── models/
│   ├── Post.js             # `posts` collection (embedded likes & comments)
│   └── User.js             # `users` collection (embedded OTP fields)
├── routes/
│   ├── authRoutes.js       # /api/v1/auth routes
│   └── postRoutes.js       # /api/v1/posts routes
├── utils/
│   ├── sendEmail.js        # Nodemailer OTP email sender
│   └── validators.js       # Strict input & disposable email domain validators
├── app.js                  # Express app setup, CORS, routes, server bootstrap
├── .env.example            # Environment variable template
├── .gitignore
└── package.json
```

---

## Database Collections (Strictly 2)

### 1. `users`
| Field | Type | Notes |
| --- | --- | --- |
| `name` | `String` | Required, trimmed, 2–50 chars |
| `username` | `String` | Required, unique, lowercase, trimmed, 3–30 chars (auto-generated from email if omitted) |
| `email` | `String` | Required, unique, lowercase, trimmed |
| `password` | `String` | Required, bcrypt-hashed, `select: false` |
| `isVerified` | `Boolean` | Default `false` |
| `otp` | `String` | SHA-256 hashed 6-digit OTP, `select: false` |
| `otpExpires` | `Date` | OTP expiration timestamp (10 minutes), `select: false` |
| `createdAt` / `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

### 2. `posts`
| Field | Type | Notes |
| --- | --- | --- |
| `authorId` | `ObjectId` | Ref `User`, required |
| `authorName` | `String` | Required |
| `authorUsername` | `String` | Required, lowercase |
| `text` | `String` | Default `""` (text or image required) |
| `imageUrl` | `String` | Default `""` (Cloudinary URL, external URL, or base64 data URI) |
| `likes` | `Array` | Embedded `{ userId, username }` subdocuments |
| `comments` | `Array` | Embedded `{ userId, username, text, createdAt }` subdocuments |
| `likesCount` / `commentsCount` | `Number` | Virtual/computed totals returned in JSON responses |
| `createdAt` / `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

**Indexes:** `{ createdAt: -1 }` and `{ authorUsername: 1, createdAt: -1 }`.

---

## Getting Started

### Prerequisites
- Node.js `>= 18.0.0`
- MongoDB (local or MongoDB Atlas)
- SMTP credentials (e.g., Gmail App Password) for signup OTP emails
- *(Optional)* Cloudinary account for persistent image hosting

### Installation

```bash
git clone <your-repo-url>
cd social-planet-backend
npm install
```

### Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Server port (default: `5000`) |
| `NODE_ENV` | No | `development` or `production` (stack traces only in development) |
| `MONGO_URI` | **Yes** | MongoDB connection string |
| `JWT_SECRET` | **Yes** | Secret key for signing JWTs |
| `JWT_EXPIRES_IN` | No | JWT expiry duration (default: `7d`) |
| `CLIENT_URL` | No | Allowed frontend origin for CORS (also allows `http://localhost:5173` and `http://localhost:3000`) |
| `CLOUDINARY_CLOUD_NAME` | Optional | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Optional | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Optional | Cloudinary API secret |
| `SMTP_HOST` | **Yes** | SMTP server host (e.g., `smtp.gmail.com`) |
| `SMTP_PORT` | **Yes** | SMTP port (`587` for TLS, `465` for SSL) |
| `SMTP_USER` | **Yes** | SMTP username / email |
| `SMTP_PASS` | **Yes** | SMTP password (use an App Password for Gmail) |
| `SMTP_FROM` | Optional | Sender header (defaults to `SocialPlanet <SMTP_USER>`) |

> **Never commit `.env` to GitHub.** It is already ignored in `.gitignore`.

### Running the Server

```bash
# Development (auto-reload with nodemon, NODE_ENV=development)
npm run dev

# Production (NODE_ENV=production)
npm run prod

# Standard start (used by Render)
npm start
```

The server starts at `http://localhost:5000` (or the configured `PORT`).

---

## API Reference

Protected routes require the HTTP header:

```http
Authorization: Bearer <JWT_TOKEN>
```

### Health Check

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` |

### Authentication (`/api/v1/auth`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/signup` | Public | Registers an unverified user and emails a 6-digit OTP (expires in 10 min) |
| `POST` | `/api/v1/auth/verify-otp` | Public | Verifies OTP, activates account, and returns `{ message, token, user }` |
| `POST` | `/api/v1/auth/resend-otp` | Public | Sends a fresh 6-digit OTP to an unverified user |
| `POST` | `/api/v1/auth/login` | Public | Authenticates a verified user and returns `{ token, user }` (`403` if unverified) |
| `GET` | `/api/v1/auth/me` | Protected | Returns the logged-in user profile |

#### Signup Request Example
```json
{
  "name": "Aarav Sharma",
  "username": "aarav_sharma",
  "email": "aarav.sharma@gmail.com",
  "password": "StrongP@ss1"
}
```
*(If `username` is omitted, a unique username is auto-generated from the email prefix.)*

#### Verify OTP Request Example
```json
{
  "email": "aarav.sharma@gmail.com",
  "otp": "123456"
}
```

#### Login Request Example
```json
{
  "email": "aarav.sharma@gmail.com",
  "password": "StrongP@ss1"
}
```

### Posts (`/api/v1/posts`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/posts` | Public | Paginated public feed |
| `POST` | `/api/v1/posts` | Protected | Create a post (text, image, or both) |
| `PUT` | `/api/v1/posts/:id/like` | Protected | Toggle like for the current user; returns updated post |
| `POST` | `/api/v1/posts/:id/comment` | Protected | Add a comment; returns updated post |
| `DELETE` | `/api/v1/posts/:id` | Protected | Delete a post (author only) |

#### Feed Query Parameters (`GET /api/v1/posts`)
| Param | Default | Description |
| --- | --- | --- |
| `page` | `1` | Page number (minimum `1`) |
| `limit` | `10` | Posts per page (`1`–`50`) |
| `sort` | `latest` | `latest`, `mostLiked`, or `mostCommented` |
| `search` | `""` | Case-insensitive filter on `text`, `authorUsername`, or `authorName` |
| `username` | `""` | Exact filter for a single user's posts |

#### Feed Response Shape
```json
{
  "posts": [
    {
      "_id": "...",
      "authorId": "...",
      "authorName": "Aarav Sharma",
      "authorUsername": "aarav_sharma",
      "text": "Hello SocialPlanet!",
      "imageUrl": "https://res.cloudinary.com/...",
      "likes": [{ "userId": "...", "username": "aarav_sharma" }],
      "comments": [
        {
          "_id": "...",
          "userId": "...",
          "username": "aarav_sharma",
          "text": "Great post!",
          "createdAt": "2026-12-20T15:00:00.000Z"
        }
      ],
      "likesCount": 1,
      "commentsCount": 1,
      "createdAt": "2026-12-20T14:55:00.000Z",
      "updatedAt": "2026-12-20T15:00:00.000Z"
    }
  ],
  "currentPage": 1,
  "totalPages": 1,
  "totalPosts": 1,
  "hasMore": false
}
```

#### Create Post (`POST /api/v1/posts`)
At least one of `text` or an image (`image` file upload or `imageUrl` string) is required.
- **JSON body:** `{ "text": "Hello!", "imageUrl": "https://..." }`
- **Multipart (`form-data`):** `text` (Text) and/or `image` (File, image MIME types only, max **5 MB**).

#### Add Comment (`POST /api/v1/posts/:id/comment`)
```json
{
  "text": "Awesome post!"
}
```

---

## Validation Rules

- **Name:** 2–50 characters; starts with a letter; allows letters, spaces, apostrophes, hyphens, and dots.
- **Username:** 3–30 characters; lowercase letters, numbers, dots, and underscores; no leading/trailing or consecutive `.`/`_`.
- **Email:** Valid email format; blocks common test/disposable domains (`example.com`, `test.com`, `mailinator.com`, `tempmail.com`, `10minutemail.com`, `guerrillamail.com`, `yopmail.com`, etc.).
- **Password:** Minimum 8 characters with at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character.

---

## Deployment (Render + MongoDB Atlas)

1. Push this repository to GitHub (confirm `.env` is not tracked).
2. Create a **Web Service** on [Render](https://render.com) connected to your repo.
3. Configure:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add all environment variables from `.env.example` in the Render dashboard (`MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, `SMTP_*`, and `CLOUDINARY_*`).
5. Set `CLIENT_URL` to your deployed frontend URL (Vercel/Netlify) so CORS allows requests from it.
