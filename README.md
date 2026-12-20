# SocialPlanet Backend API

RESTful backend for **SocialPlanet**, a mini social post application built for the **3W Full Stack Internship Assignment** (Task 1).

Users can register with email OTP verification, reset forgotten passwords via OTP, log in with short-lived JWT access tokens + rotating HttpOnly refresh cookies, create text and/or image posts, browse a cursor- or offset-paginated public feed, like and comment atomically, and delete their own posts (with automatic Cloudinary cleanup) — all backed by **strictly two MongoDB collections** (`users` and `posts`).

---

## Tech Stack

- **Runtime:** Node.js `>=18` (ES Modules / `"type": "module"`)
- **Framework:** Express.js
- **Database:** MongoDB with Mongoose
- **Authentication:** JWT access tokens + rotating HttpOnly refresh cookies (`jsonwebtoken`, `cookie-parser`, `bcryptjs`)
- **Email OTP:** Nodemailer (SMTP 6-digit OTP for signup verification & password reset)
- **Image Uploads:** Multer (memory storage) + Cloudinary (with cleanup on delete & URL/base64 fallback)
- **Security & Performance:** `helmet`, `express-rate-limit`, `compression`, `cors`, `dotenv`
- **Docs & Testing:** OpenAPI 3.0 / Swagger UI (`swagger-ui-express`), Node built-in test runner + `supertest`

---

## Key Features

1. **Strictly 2 MongoDB Collections (`users` and `posts`)** — likes, comments, OTPs, and refresh token hashes are embedded directly inside their respective documents.
2. **Email OTP Verification & Forgot/Reset Password** — 6-digit OTPs generated with `crypto.randomInt`, stored SHA-256 hashed with 10-minute expiry (`otp`/`otpExpires` for signup, separate `resetOtp`/`resetOtpExpires` for password reset). Login is blocked until email is verified; password reset revokes active sessions.
3. **Short-Lived Access JWT + Rotating HttpOnly Refresh Cookies** — `15m` access token paired with a `7d` refresh cookie stored SHA-256 hashed in `User.refreshTokenHash`, rotated on `/refresh` with reuse detection, and revoked on `/logout`.
4. **Rate Limiting & Security Headers** — `helmet` HTTP security headers plus tiered `express-rate-limit` rules across API, auth, and OTP email routes (`trust proxy` enabled for Render).
5. **Atomic Likes & Comments** — Uses MongoDB atomic `$pull` / `$push` via `findOneAndUpdate` to prevent race conditions under concurrent requests.
6. **Render-Safe Cloudinary Uploads & Cleanup** — `multer.memoryStorage()` streams images directly to Cloudinary (`socialplanet/posts`), persists `imagePublicId`, and automatically deletes the asset when the post is deleted.
7. **Cursor-Based & Offset Pagination + Compression** — Compound index `{ createdAt: -1, _id: -1 }` powers opaque cursor pagination (`?cursor=...`) alongside classic `page`/`limit` pagination, with `compression` middleware for smaller payloads.
8. **Interactive Swagger Docs (`/api/docs`) & Automated Tests (`npm test`)** — Browse and test every endpoint in the browser at `/api/docs` (raw spec at `/api/docs.json`), and run the automated test suite with `npm test`.

---

## Project Structure

```text
social-planet-backend/
├── config/
│   ├── cloudinary.js       # Cloudinary upload & delete helpers
│   ├── db.js               # MongoDB connection helper
│   └── swagger.js          # OpenAPI 3.0.3 specification for /api/docs
├── controllers/
│   ├── authController.js   # Signup, OTP, login, refresh, logout, password reset, me
│   └── postController.js   # Cursor/offset feed, create, atomic like/comment, delete + cleanup
├── middleware/
│   ├── auth.js             # JWT Bearer access-token verification middleware
│   ├── errorHandler.js     # 404 & centralized Express error handler
│   ├── rateLimiter.js      # General, auth, and OTP email rate limiters
│   └── upload.js           # Multer memoryStorage image upload (5 MB max)
├── models/
│   ├── Post.js             # `posts` collection (embedded likes, comments, imagePublicId)
│   └── User.js             # `users` collection (embedded OTPs, refreshTokenHash)
├── routes/
│   ├── authRoutes.js       # /api/v1/auth routes
│   └── postRoutes.js       # /api/v1/posts routes
├── tests/
│   └── api.test.js         # Automated API & unit test suite (node:test + supertest)
├── utils/
│   ├── sendEmail.js        # Nodemailer signup & password-reset OTP email senders
│   └── validators.js       # Strict input & disposable email domain validators
├── app.js                  # Express setup (Helmet, CORS, compression, cookies, Swagger)
├── .env.example            # Environment variable template
├── .gitignore
└── package.json
```

---

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `5000` | Server port |
| `NODE_ENV` | No | `development` | `development` or `production` (`Secure` + `SameSite=None` cookies in prod) |
| `MONGO_URI` | **Yes** | — | MongoDB Atlas connection string |
| `JWT_SECRET` | **Yes** | — | Secret key for signing access JWTs |
| `JWT_EXPIRES_IN` | No | `15m` | Access token expiry duration |
| `JWT_REFRESH_SECRET` | Recommended | `<JWT_SECRET>_refresh` | Separate secret key for signing refresh cookies |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Refresh token expiry duration |
| `CLIENT_URL` | No | — | Comma-separated allowed frontend origin(s) for CORS |
| `CLOUDINARY_CLOUD_NAME` | Optional | — | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Optional | — | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Optional | — | Cloudinary API secret |
| `SMTP_HOST` | **Yes** | — | SMTP host (e.g. `smtp.gmail.com`) |
| `SMTP_PORT` | **Yes** | — | SMTP port (`587` TLS / `465` SSL) |
| `SMTP_USER` | **Yes** | — | SMTP email / username |
| `SMTP_PASS` | **Yes** | — | SMTP password (Gmail App Password) |
| `SMTP_FROM` | Optional | `SocialPlanet <SMTP_USER>` | Email sender header |

---

## Running & Testing

```bash
# Development (nodemon + NODE_ENV=development)
npm run dev

# Production (NODE_ENV=production)
npm run prod

# Standard start (used by Render)
npm start

# Run automated tests (node:test + supertest)
npm test
```

Interactive Swagger docs: `http://localhost:5000/api/docs` (production: `https://social-planet-backend.onrender.com/api/docs`).

---

## API Reference

Protected routes require `Authorization: Bearer <ACCESS_JWT>`.
Cross-origin auth cookie calls (`/refresh`, `/logout`, `/login`, `/verify-otp`) require `credentials: 'include'` (Fetch) or `withCredentials: true` (Axios).

### Health & Docs
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` |
| `GET` | `/api/docs` | Public | Interactive Swagger UI |
| `GET` | `/api/docs.json` | Public | Raw OpenAPI 3.0.3 JSON spec |

### Auth (`/api/v1/auth`)
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/signup` | Public (rate-limited) | Register user & send 6-digit verification OTP |
| `POST` | `/api/v1/auth/verify-otp` | Public (rate-limited) | Verify OTP, return `{ message, token, user }` & set `refreshToken` cookie |
| `POST` | `/api/v1/auth/resend-otp` | Public (strict limit) | Resend verification OTP email |
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | Return `{ token, user }` & set `refreshToken` cookie (`403` if unverified) |
| `POST` | `/api/v1/auth/refresh` | Refresh cookie | Rotate `refreshToken` cookie & return new `{ token, user }` |
| `POST` | `/api/v1/auth/logout` | Public | Revoke stored refresh hash & clear `refreshToken` cookie |
| `POST` | `/api/v1/auth/forgot-password` | Public (strict limit) | Send 6-digit password reset OTP (generic response to avoid enumeration) |
| `POST` | `/api/v1/auth/reset-password` | Public (rate-limited) | Verify reset OTP, update password & revoke active sessions |
| `GET` | `/api/v1/auth/me` | Protected | Return logged-in user profile |

### Posts (`/api/v1/posts`)
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/posts` | Public | Paginated feed (`cursor`, `page`, `limit`, `sort`, `search`, `username`); returns `{ posts, currentPage, totalPages, totalPosts, hasMore, nextCursor }` |
| `POST` | `/api/v1/posts` | Protected | Create post (text, image file upload, or `imageUrl`) |
| `PUT` | `/api/v1/posts/:id/like` | Protected | Atomically toggle like; returns updated post |
| `POST` | `/api/v1/posts/:id/comment` | Protected | Atomically add comment; returns updated post |
| `DELETE` | `/api/v1/posts/:id` | Protected | Author-only delete + Cloudinary image cleanup |

---

## Deployment (Render + MongoDB Atlas)

1. Push to GitHub (`.env` is ignored via `.gitignore`).
2. Render Web Service settings:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Add all variables from `.env.example` in **Render → Environment** (including `JWT_REFRESH_SECRET` and `CLIENT_URL`).
