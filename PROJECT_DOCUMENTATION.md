# SocialPlanet — Full Stack Project Documentation

**3W Full Stack Internship Assignment — Task 1: Mini Social Post Application**

SocialPlanet is a full-stack social posting platform inspired by the TaskPlanet Social Page. Users can register with email OTP verification, reset passwords securely, manage their profile and avatar, post text, images, or short videos, browse a paginated public feed, like and comment in real time, and share single-post permalinks — all built strictly on **two MongoDB collections** (`users` and `posts`).

---

## Live Deployments

| Component | Platform | URL |
| --- | --- | --- |
| **Frontend** | Vercel | https://social-planet-nine.vercel.app |
| **Backend API** | Render | https://social-planet-backend.onrender.com |
| **API Docs (Swagger)** | Render | https://social-planet-backend.onrender.com/api/docs |
| **Health Check** | Render | https://social-planet-backend.onrender.com/api/health |
| **Database** | MongoDB Atlas | Cloud cluster (`users` & `posts` collections) |

---

## System Architecture

```mermaid
flowchart LR
  User["User (Browser / Mobile)"] --> FE["Frontend (React + Vite + MUI on Vercel)"]
  FE -- "HTTPS REST + Bearer JWT + HttpOnly Cookie" --> BE["Backend (Node.js + Express on Render)"]
  BE --> DB["MongoDB Atlas (users, posts)"]
  BE --> CLD["Cloudinary (Images, Videos, Avatars)"]
  BE --> BRV["Brevo HTTP API (OTP Emails)"]
```

---

## Tech Stack

### Frontend
- **React 18** + **Vite 6**
- **Material UI (MUI v6)** + **Emotion** + **@mui/icons-material** + **@fontsource/roboto**
- **React Router DOM v7**
- **Axios** (shared instance + Bearer token interceptor)
- **Styling:** Material UI + minimal CSS *(no TailwindCSS)*

### Backend
- **Node.js `>=18`** (ES Modules / `"type": "module"`)
- **Express.js** (modular MVC structure)
- **MongoDB** with **Mongoose** (strictly 2 collections)
- **Authentication:** `jsonwebtoken` + `bcryptjs` + `cookie-parser`
- **Security & Performance:** `helmet`, `express-rate-limit`, `compression`, `cors`
- **Media Handling:** `multer` (`memoryStorage`) + **Cloudinary**
- **Email Service:** **Brevo HTTP API** via native `fetch` (Render-safe)
- **Documentation & Testing:** `swagger-ui-express` (OpenAPI 3.0.3), `node:test` + `supertest`

---

## 3W Assignment Compliance Checklist

| Requirement | Status | Implementation |
| --- | --- | --- |
| Signup & login with email/password stored in MongoDB | ✅ | `POST /api/v1/auth/signup`, `login`, `me` + Email OTP verification |
| Post text, image, or both (neither mandatory) | ✅ | `POST /api/v1/posts` (+ bonus MP4/WebM/MOV video support) |
| Public feed with username, content, likes & comments count | ✅ | `GET /api/v1/posts` returns `authorUsername`, `text`, `imageUrl`, `mediaType`, `likesCount`, `commentsCount` |
| Like & comment on any post, saving usernames | ✅ | `likes: [{ userId, username }]`, `comments: [{ userId, username, text, createdAt }]` |
| Instant UI updates | ✅ | Like, comment, delete-comment, and edit-post endpoints return the full updated post |
| **Only 2 MongoDB collections** | ✅ | Strictly `users` and `posts` (likes, comments, OTPs, and refresh token hashes are embedded) |
| **No TailwindCSS** | ✅ | Built with Material UI (MUI v6) + minimal CSS |
| Deployment (Vercel + Render + MongoDB Atlas) | ✅ | Live in production |
| Bonus: pagination, clean architecture, comments | ✅ | Cursor & offset pagination, MVC, Swagger docs, 23 automated tests |

---

## Part 1: Frontend

### Features
- **Authentication & Email OTP Verification (`/auth`)**
  - Protected routes redirect unauthenticated users to `/auth`.
  - Clean minimal **Sign in**, **Create account**, and **Verification required (OTP)** views.
  - Password visibility toggle on login and signup forms.
  - Live strong-password requirement check circles (`8+ chars`, `Uppercase`, `Lowercase`, `Number`, `Special`).
  - Resend OTP with a 30-second cooldown timer.
  - Auth session management via `AuthContext`.
- **Social Feed (`/`)**
  - Responsive **3-column desktop layout** (left sidebar navigation, center feed, right live overview & quick filters) and **mobile-first layout** with bottom navigation and floating `+` **Create Post** modal.
  - **Create Post:** text only, media only, or both (file upload via `multipart/form-data` or image URL) with removable live preview.
  - **Search & Sorting:** debounced search bar synced between desktop header and mobile feed; filter chips (`All Posts`, `Most Liked`, `Most Commented`).
  - **Post Card:** author header, author-only delete, clickable image lightbox, share-link copy with toast, instant optimistic like toggle with **Liked By** usernames dialog, and expandable inline comments.
  - **Pagination:** `Load More Posts` button using `hasMore` / pagination metadata with MUI `Skeleton` loaders.
- **User Profile (`/profile` & `/profile/:username`)**
  - Cover banner, overlapping avatar, name, `@username`, join date, post count, total likes received, and `Posts` / `Photos` tabs.
- **Light & Dark Mode**
  - Built with MUI `ThemeProvider` + `CssBaseline`, toggled from header/sidebar, persisted in `localStorage`.
- **Custom Branding**
  - Adaptive inline SVG `SocialPlanetLogo` for light and dark themes.

### Frontend Folder Structure
```text
├── src/
│   ├── api/
│   │   └── axios.js                  # Shared Axios instance + Bearer token interceptor
│   ├── components/
│   │   ├── CreatePostCard.jsx        # Desktop/inline post composer (file + URL)
│   │   ├── DesktopSidebar.jsx        # Left navigation rail (desktop md+)
│   │   ├── MobileBottomNav.jsx       # Fixed bottom nav bar (mobile)
│   │   ├── MobileCreatePostModal.jsx # Full-screen create post modal (mobile)
│   │   ├── Navbar.jsx                # Sticky top header with synced desktop search
│   │   ├── PostCard.jsx              # Post card with likes dialog & inline comments
│   │   ├── PostSkeleton.jsx          # Loading skeleton placeholder
│   │   └── SocialPlanetLogo.jsx      # Custom adaptive SVG wordmark
│   ├── context/
│   │   ├── AuthContext.jsx           # Auth state (login, signup, OTP, logout)
│   │   ├── SearchContext.jsx         # Shared search query state
│   │   └── ThemeContext.jsx          # Light/Dark MUI theme provider
│   ├── pages/
│   │   ├── AuthPage.jsx              # Sign in, Create account, Verify OTP
│   │   ├── FeedPage.jsx              # Main social feed
│   │   └── ProfilePage.jsx           # User profile & posts
│   ├── utils/
│   │   └── formatTime.js             # Relative time, join date & avatar initials
│   ├── App.jsx                       # Router & ProtectedRoute guard
│   ├── index.css                     # Minimal global CSS
│   └── main.jsx                      # Entry point
├── .env.example
├── index.html
├── package.json
├── vercel.json                       # SPA rewrite rules for Vercel
└── vite.config.js
```

### Frontend Environment Variables
```env
VITE_API_URL=https://social-planet-backend.onrender.com/api/v1
```
*(For local dev: `http://localhost:5000/api/v1` — note that the backend mounts auth and post routes under `/api/v1`, while `/api/health` and `/api/docs` are under `/api`.)*

### Frontend Scripts
```bash
npm install
npm run dev      # Local dev server
npm run build    # Production bundle
npm run preview  # Preview production build
```

---

## Part 2: Backend

### Features
1. **Strictly 2 MongoDB Collections** (`users` and `posts`).
2. **Email OTP Verification & Password Reset** via **Brevo HTTP API** (`10s` timeout, works reliably on Render's free tier where SMTP ports are blocked). OTPs are 6-digit, generated with `crypto.randomInt`, SHA-256 hashed, and expire in 10 minutes.
3. **Short-Lived Access JWT (`15m`) + Rotating HttpOnly Refresh Cookie (`7d`)** with SHA-256 storage, reuse detection, and `SameSite=None; Secure` in production for Vercel ↔ Render cross-origin sessions.
4. **Rate Limiting & Security Headers** via `helmet` and tiered `express-rate-limit` rules (`apiLimiter`, `authLimiter`, `otpEmailLimiter`) with `trust proxy` enabled for Render.
5. **Atomic Likes, Comments & Comment Deletion** using MongoDB `$pull` / `$push` via `findOneAndUpdate` and `findByIdAndUpdate` to prevent race conditions.
6. **Image, Video & Profile Picture Uploads** via `multer.memoryStorage()` streamed directly to Cloudinary (`socialplanet/posts` and `socialplanet/avatars`) with automatic asset cleanup on delete/replace (images ≤ **5 MB**, MP4/WebM/MOV videos ≤ **15 MB**).
7. **Cursor-Based & Offset Pagination + Compression** powered by compound index `{ createdAt: -1, _id: -1 }` and `compression()`.
8. **Interactive Swagger Docs (`/api/docs`) & Automated Tests (`npm test`)** — 23 passing unit/integration tests using `node:test` + `supertest`.

### Backend Folder Structure
```text
social-planet-backend/
├── config/
│   ├── cloudinary.js       # Cloudinary upload & delete helpers
│   ├── db.js               # MongoDB connection helper
│   └── swagger.js          # OpenAPI 3.0.3 specification for /api/docs
├── controllers/
│   ├── authController.js   # Auth, OTP, refresh, logout, password reset, profile
│   └── postController.js   # Feed, permalink, CRUD, atomic likes & comments
├── middleware/
│   ├── auth.js             # JWT Bearer access-token verification
│   ├── errorHandler.js     # 404 & centralized error handler
│   ├── rateLimiter.js      # General, auth, and OTP email rate limiters
│   └── upload.js           # Multer memoryStorage (media & profilePic)
├── models/
│   ├── Post.js             # `posts` collection
│   └── User.js             # `users` collection
├── routes/
│   ├── authRoutes.js       # /api/v1/auth routes
│   └── postRoutes.js       # /api/v1/posts routes
├── tests/
│   └── api.test.js         # 23 automated tests (node:test + supertest)
├── utils/
│   ├── sendEmail.js        # Brevo HTTP API OTP email sender (10s timeout)
│   └── validators.js       # Strict input & disposable email domain validators
├── app.js                  # Express app entry point
├── .env.example
├── .gitignore
└── package.json
```

### Database Schema (Strictly 2 Collections)

#### 1. `users`
| Field | Type | Notes |
| --- | --- | --- |
| `name` | `String` | Required, trimmed, 2–50 chars |
| `username` | `String` | Required, unique, lowercase, 3–30 chars (auto-generated from email if omitted) |
| `email` | `String` | Required, unique, lowercase, disposable/test domains blocked |
| `password` | `String` | Required, `bcryptjs`-hashed, `select: false` |
| `isVerified` | `Boolean` | Default `false` |
| `profilePicUrl` | `String` | Default `""` |
| `profilePicPublicId` | `String` | Cloudinary `public_id` for cleanup |
| `bio` | `String` | Default `""`, max 160 chars |
| `otp` / `otpExpires` | `String` / `Date` | SHA-256 signup OTP + 10-min expiry, `select: false` |
| `resetOtp` / `resetOtpExpires` | `String` / `Date` | SHA-256 password reset OTP + 10-min expiry, `select: false` |
| `refreshTokenHash` | `String` | SHA-256 active refresh token hash, `select: false` |
| `createdAt` / `updatedAt` | `Date` | Mongoose `timestamps: true` |

#### 2. `posts`
| Field | Type | Notes |
| --- | --- | --- |
| `authorId` | `ObjectId` | Ref `User`, required |
| `authorName` | `String` | Denormalized, synced on profile update |
| `authorUsername` | `String` | Denormalized, lowercase, synced on profile update |
| `authorProfilePic` | `String` | Denormalized, synced on avatar update/remove |
| `text` | `String` | Default `""` (text or media required) |
| `imageUrl` | `String` | Cloudinary URL, external URL, or base64 fallback (for images) |
| `imagePublicId` | `String` | Cloudinary `public_id` for cleanup on delete |
| `mediaType` | `String` | `"" \| "image" \| "video"` |
| `likes` | `Array` | Embedded `{ userId, username }` subdocuments |
| `comments` | `Array` | Embedded `{ _id, userId, username, text, createdAt }` subdocuments |
| `likesCount` / `commentsCount` | `Number` | Virtual/computed counts returned in responses |
| `createdAt` / `updatedAt` | `Date` | Mongoose `timestamps: true` |

**Indexes:** `{ createdAt: -1, _id: -1 }` and `{ authorUsername: 1, createdAt: -1, _id: -1 }`.

### Complete Backend API Reference

Protected routes require header: `Authorization: Bearer <ACCESS_JWT>`.
Cookie-based auth endpoints (`login`, `verify-otp`, `refresh`, `logout`) require `withCredentials: true` (Axios) or `credentials: 'include'` (Fetch).

#### System & Docs
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` |
| `GET` | `/api/docs` | Public | Interactive Swagger UI |
| `GET` | `/api/docs.json` | Public | Raw OpenAPI 3.0.3 JSON spec |

#### Authentication & Profile (`/api/v1/auth`)
| Method | Endpoint | Access | Body / Params | Description |
| --- | --- | --- | --- | --- |
| `POST` | `/api/v1/auth/signup` | Public (rate-limited) | `{ name, username?, email, password }` | Create unverified user & send 6-digit OTP |
| `POST` | `/api/v1/auth/verify-otp` | Public (rate-limited) | `{ email, otp }` | Verify OTP, set refresh cookie, return `{ token, user }` |
| `POST` | `/api/v1/auth/resend-otp` | Public (strict limit) | `{ email }` | Resend 6-digit verification OTP |
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | `{ email, password }` | Set refresh cookie, return `{ token, user }` (`403` if unverified) |
| `POST` | `/api/v1/auth/refresh` | Refresh cookie | — | Rotate refresh cookie & return fresh `{ token, user }` |
| `POST` | `/api/v1/auth/logout` | Public | — | Revoke refresh hash & clear cookie |
| `POST` | `/api/v1/auth/forgot-password` | Public (strict limit) | `{ email }` | Send 6-digit password reset OTP (generic response) |
| `POST` | `/api/v1/auth/reset-password` | Public (rate-limited) | `{ email, otp, newPassword }` | Reset password & revoke active sessions |
| `GET` | `/api/v1/auth/me` | Protected | — | Return logged-in user profile |
| `PUT` | `/api/v1/auth/profile` | Protected | `{ name?, username?, bio? }` | Update profile & sync existing posts |
| `PUT` | `/api/v1/auth/profile-pic` | Protected | `form-data` (`profilePic`/`avatar`/`image`) or `{ profilePicUrl }` | Upload/replace avatar (≤ 5 MB), clean up old Cloudinary image, sync posts |
| `DELETE` | `/api/v1/auth/profile-pic` | Protected | — | Remove avatar from Cloudinary, user & posts |
| `GET` | `/api/v1/auth/users/:username` | Public | — | Public profile fields + `postsCount` |

#### Posts (`/api/v1/posts`)
| Method | Endpoint | Access | Body / Query | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/api/v1/posts` | Public | `?cursor=&page=1&limit=10&sort=latest\|mostLiked\|mostCommented&search=&username=` | Paginated feed (`{ posts, currentPage, totalPages, totalPosts, hasMore, nextCursor }`) |
| `GET` | `/api/v1/posts/:id` | Public | — | Single post permalink |
| `POST` | `/api/v1/posts` | Protected | `form-data` (`text`, `media`/`image`/`video`) or JSON (`{ text, imageUrl }`) | Create post (image ≤ 5 MB, video ≤ 15 MB) |
| `PUT` | `/api/v1/posts/:id` | Protected | `{ text }` | Edit post caption (author only) |
| `PUT` | `/api/v1/posts/:id/like` | Protected | — | Atomically toggle like; returns updated post |
| `POST` | `/api/v1/posts/:id/comment` | Protected | `{ text }` | Atomically add comment; returns updated post |
| `DELETE` | `/api/v1/posts/:id/comment/:commentId` | Protected | — | Delete comment (comment author or post author) |
| `DELETE` | `/api/v1/posts/:id` | Protected | — | Delete post (author only) + Cloudinary cleanup |

### Backend Environment Variables
| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Server port (default `5000`) |
| `NODE_ENV` | No | `development` or `production` |
| `MONGO_URI` | **Yes** | MongoDB Atlas connection string (`mongodb+srv://...`) |
| `JWT_SECRET` | **Yes** | Access token signing secret |
| `JWT_EXPIRES_IN` | No | Access token expiry (default `15m`) |
| `JWT_REFRESH_SECRET` | Recommended | Refresh token signing secret |
| `JWT_REFRESH_EXPIRES_IN` | No | Refresh token expiry (default `7d`) |
| `CLIENT_URL` | No | Comma-separated allowed frontend origin(s) for CORS |
| `CLOUDINARY_CLOUD_NAME` | Recommended | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Recommended | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Recommended | Cloudinary API secret |
| `BREVO_API_KEY` | **Yes** | Brevo HTTP API key (`xkeysib-...`) |
| `EMAIL_FROM` | **Yes** | Verified sender email in Brevo |

### Backend Scripts & Testing
```bash
npm install
npm run dev    # Development (nodemon)
npm run prod   # Production (NODE_ENV=production)
npm start      # Render start command
npm test       # Automated test suite (23 passing tests)
```

---

## Validation Rules
- **Name:** 2–50 characters; letters, spaces, apostrophes, hyphens, and dots only.
- **Username:** 3–30 characters; lowercase letters, digits, dots, underscores; no leading/trailing or consecutive `.`/`_`.
- **Email:** Valid email format; blocks common disposable/test domains (`example.com`, `test.com`, `mailinator.com`, `tempmail.com`, `yopmail.com`, etc.).
- **Password:** Minimum 8 characters with uppercase, lowercase, number, and special character.
- **Bio:** Up to 160 characters.
- **Media:** Images `image/*` ≤ **5 MB**; Videos `video/mp4`, `video/webm`, `video/quicktime` ≤ **15 MB**.

---

## Local Alignment Note (Frontend ↔ Backend)
Notice one small path alignment between the frontend README and backend:
- The backend serves routes at `/api/v1/auth/...` and `/api/v1/posts/...`, so set `VITE_API_URL` in the frontend `.env` (and Vercel) to:
  - Local: `http://localhost:5000/api/v1`
  - Production: `https://social-planet-backend.onrender.com/api/v1`
- Newly added backend endpoints (`refresh`, `logout`, `forgot-password`, `reset-password`, `profile`, `profile-pic`, `users/:username`, `GET/PUT /posts/:id`, `DELETE /posts/:id/comment/:commentId`, and `mediaType` for videos) can be adopted progressively in the frontend without breaking existing features.
