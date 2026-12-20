import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { fileURLToPath } from 'node:url';
import connectDB from './config/db.js';
import swaggerSpec from './config/swagger.js';
import authRoutes from './routes/authRoutes.js';
import postRoutes from './routes/postRoutes.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

// Trust first proxy (Render) so rate limiters and secure cookies use real client IP/protocol
app.set('trust proxy', 1);

// Build allowed CORS origins list (env CLIENT_URL supports comma-separated origins)
const envOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

const allowedOrigins = [
  ...envOrigins,
  'https://social-planet-nine.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no Origin header (e.g., curl, Postman, server-to-server)
    if (!origin) {
      return callback(null, true);
    }
    const normalizedOrigin = origin.trim().replace(/\/$/, '');
    if (allowedOrigins.includes(normalizedOrigin)) {
      return callback(null, true);
    }
    const corsError = new Error(`Origin ${origin} is not allowed by CORS.`);
    corsError.statusCode = 403;
    return callback(corsError, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

// Security headers (allow cross-origin API/image reads)
const apiHelmet = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});
const docsHelmet = helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

app.use((req, res, next) => {
  if (req.path.startsWith('/api/docs')) {
    return docsHelmet(req, res, next);
  }
  return apiHelmet(req, res, next);
});

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Gzip/Brotli response compression for faster payloads
app.use(compression());

// Parse cookies (used for HttpOnly rotating refresh tokens)
app.use(cookieParser());

// Parse JSON and URL-encoded bodies (10mb limit to support base64 image fallbacks)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// General rate limiter across API routes
app.use('/api', apiLimiter);

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Interactive OpenAPI / Swagger documentation
app.get('/api/docs.json', (_req, res) => {
  res.status(200).json(swaggerSpec);
});
app.use(
  '/api/docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: 'SocialPlanet API Docs',
  })
);

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/posts', postRoutes);

// 404 & centralized error handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`SocialPlanet API server running on port ${PORT}`);
      console.log(`Swagger docs available at http://localhost:${PORT}/api/docs`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

// Only auto-start when executed directly (keeps app importable for checks/tests)
const isMainModule =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainModule) {
  startServer();
}

export default app;
