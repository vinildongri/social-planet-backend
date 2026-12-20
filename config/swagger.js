const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'SocialPlanet API',
    version: '1.0.0',
    description:
      'RESTful backend API for SocialPlanet (3W Full Stack Internship Assignment). Strictly uses 2 MongoDB collections (`users` and `posts`), JWT access + rotating HttpOnly refresh tokens, email OTP verification & password reset, Cloudinary image uploads with automatic cleanup, atomic likes/comments, cursor-based pagination, rate limiting, and Helmet security headers.',
  },
  servers: [
    {
      url: '/',
      description: 'Current server',
    },
    {
      url: 'https://social-planet-backend.onrender.com',
      description: 'Production (Render)',
    },
    {
      url: 'http://localhost:5000',
      description: 'Local development',
    },
  ],
  tags: [
    { name: 'Health', description: 'Service status check' },
    {
      name: 'Auth',
      description: 'Signup, email OTP verification, login, refresh token rotation, logout, and password reset',
    },
    {
      name: 'Posts',
      description: 'Public paginated feed, create post, atomic likes/comments, and author-only delete',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      refreshCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'refreshToken',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          _id: { type: 'string', example: '6765a1234567890abcdef123' },
          name: { type: 'string', example: 'Aarav Sharma' },
          username: { type: 'string', example: 'aarav_sharma' },
          email: { type: 'string', example: 'aarav.sharma@gmail.com' },
          isVerified: { type: 'boolean', example: true },
          profilePicUrl: {
            type: 'string',
            example: 'https://res.cloudinary.com/demo/image/upload/avatar.jpg',
          },
          bio: {
            type: 'string',
            example: 'Building cool stuff on SocialPlanet',
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Like: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
          username: { type: 'string', example: 'aarav_sharma' },
        },
      },
      Comment: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          userId: { type: 'string' },
          username: { type: 'string', example: 'aarav_sharma' },
          text: { type: 'string', example: 'Great post!' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Post: {
        type: 'object',
        properties: {
          _id: { type: 'string', example: '6765b1234567890abcdef456' },
          authorId: { type: 'string' },
          authorName: { type: 'string', example: 'Aarav Sharma' },
          authorUsername: { type: 'string', example: 'aarav_sharma' },
          authorProfilePic: {
            type: 'string',
            example: 'https://res.cloudinary.com/demo/image/upload/avatar.jpg',
          },
          text: { type: 'string', example: 'Hello SocialPlanet!' },
          imageUrl: {
            type: 'string',
            example: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
          },
          imagePublicId: {
            type: 'string',
            example: 'socialplanet/posts/abc123',
          },
          mediaType: {
            type: 'string',
            enum: ['', 'image', 'video'],
            example: 'image',
          },
          likes: { type: 'array', items: { $ref: '#/components/schemas/Like' } },
          comments: {
            type: 'array',
            items: { $ref: '#/components/schemas/Comment' },
          },
          likesCount: { type: 'integer', example: 1 },
          commentsCount: { type: 'integer', example: 1 },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      FeedResponse: {
        type: 'object',
        properties: {
          posts: { type: 'array', items: { $ref: '#/components/schemas/Post' } },
          currentPage: { type: 'integer', example: 1 },
          totalPages: { type: 'integer', example: 3 },
          totalPosts: { type: 'integer', example: 25 },
          hasMore: { type: 'boolean', example: true },
          nextCursor: {
            type: 'string',
            nullable: true,
            example: 'eyJjcmVhdGVkQXQiOiIyMDI2LTEyLTIwVDE1OjAwOjAwLjAwMFoiLCJpZCI6IjY3NjViMTIzNDU2Nzg5MGFiY2RlZjQ1NiJ9',
          },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          message: { type: 'string', example: 'Something went wrong.' },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check',
        responses: {
          200: {
            description: 'Server is healthy',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { status: { type: 'string', example: 'ok' } },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/auth/signup': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user and send verification OTP email',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                  name: { type: 'string', example: 'Aarav Sharma' },
                  username: { type: 'string', example: 'aarav_sharma' },
                  email: { type: 'string', example: 'aarav.sharma@gmail.com' },
                  password: { type: 'string', example: 'StrongP@ss1' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Account created; 6-digit OTP sent via email' },
          400: {
            description: 'Validation error',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          409: { description: 'Email or username already exists' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/v1/auth/verify-otp': {
      post: {
        tags: ['Auth'],
        summary: 'Verify signup OTP, issue access JWT and HttpOnly refresh cookie',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'otp'],
                properties: {
                  email: { type: 'string', example: 'aarav.sharma@gmail.com' },
                  otp: { type: 'string', example: '123456' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Verified and logged in',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    message: { type: 'string' },
                    token: { type: 'string' },
                    user: { $ref: '#/components/schemas/User' },
                  },
                },
              },
            },
          },
          400: { description: 'Invalid or expired OTP' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/v1/auth/resend-otp': {
      post: {
        tags: ['Auth'],
        summary: 'Resend signup verification OTP',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'aarav.sharma@gmail.com' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'New OTP sent' },
          400: { description: 'Already verified or invalid email' },
          404: { description: 'User not found' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in and receive access JWT + rotating HttpOnly refresh cookie',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'aarav.sharma@gmail.com' },
                  password: { type: 'string', example: 'StrongP@ss1' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Authenticated',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    token: { type: 'string' },
                    user: { $ref: '#/components/schemas/User' },
                  },
                },
              },
            },
          },
          401: { description: 'Invalid email or password' },
          403: { description: 'Email not yet verified' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/v1/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh cookie and issue a fresh access JWT',
        security: [{ refreshCookie: [] }],
        responses: {
          200: {
            description: 'New access token issued and refresh cookie rotated',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    token: { type: 'string' },
                    user: { $ref: '#/components/schemas/User' },
                  },
                },
              },
            },
          },
          401: { description: 'Missing, invalid, expired, or revoked refresh token' },
        },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke stored refresh token and clear refresh cookie',
        responses: {
          200: { description: 'Logged out successfully' },
        },
      },
    },
    '/api/v1/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Send a 6-digit password reset OTP to the user email',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'aarav.sharma@gmail.com' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description:
              'Generic success message returned to avoid leaking account existence',
          },
          400: { description: 'Invalid email format' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/v1/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Verify reset OTP, update password, and revoke active sessions',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'otp', 'newPassword'],
                properties: {
                  email: { type: 'string', example: 'aarav.sharma@gmail.com' },
                  otp: { type: 'string', example: '123456' },
                  newPassword: { type: 'string', example: 'NewStrongP@ss2' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Password reset successfully' },
          400: { description: 'Invalid/expired OTP or weak password' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/v1/auth/profile': {
      put: {
        tags: ['Auth'],
        summary: 'Update logged-in user profile (name, username, bio) & sync to posts',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string', example: 'Aarav Sharma' },
                  username: { type: 'string', example: 'aarav_sharma' },
                  bio: { type: 'string', example: 'Full-stack developer' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Profile updated' },
          400: { description: 'Validation error' },
          401: { description: 'Unauthorized' },
          409: { description: 'Username already taken' },
        },
      },
    },
    '/api/v1/auth/users/{username}': {
      get: {
        tags: ['Auth'],
        summary: 'Get public profile by username (safe fields + postsCount)',
        parameters: [
          {
            name: 'username',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: { description: 'Public profile returned' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/v1/auth/profile-pic': {
      put: {
        tags: ['Auth'],
        summary: 'Upload or replace profile picture (image max 5 MB; syncs to posts)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  profilePic: { type: 'string', format: 'binary' },
                  avatar: { type: 'string', format: 'binary' },
                  image: { type: 'string', format: 'binary' },
                  profilePicUrl: { type: 'string' },
                },
              },
            },
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  profilePicUrl: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Profile picture updated' },
          400: { description: 'Missing file or invalid image' },
          401: { description: 'Unauthorized' },
        },
      },
      delete: {
        tags: ['Auth'],
        summary: 'Remove profile picture and clean up Cloudinary asset',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Profile picture removed' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get currently authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Current user profile',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    user: { $ref: '#/components/schemas/User' },
                  },
                },
              },
            },
          },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/v1/posts': {
      get: {
        tags: ['Posts'],
        summary: 'Get paginated public feed (supports both cursor and offset pagination)',
        parameters: [
          {
            name: 'cursor',
            in: 'query',
            description: 'Opaque cursor from previous response `nextCursor` (for `sort=latest`)',
            schema: { type: 'string' },
          },
          {
            name: 'page',
            in: 'query',
            description: 'Page number for offset pagination (default 1)',
            schema: { type: 'integer', default: 1, minimum: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            description: 'Number of posts per page (1-50, default 10)',
            schema: { type: 'integer', default: 10, minimum: 1, maximum: 50 },
          },
          {
            name: 'sort',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['latest', 'mostLiked', 'mostCommented'],
              default: 'latest',
            },
          },
          {
            name: 'search',
            in: 'query',
            schema: { type: 'string' },
          },
          {
            name: 'username',
            in: 'query',
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: {
            description: 'Paginated feed response',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/FeedResponse' },
              },
            },
          },
          400: { description: 'Invalid cursor value' },
        },
      },
      post: {
        tags: ['Posts'],
        summary: 'Create a post with text, image (max 5 MB), or video (MP4/WebM/MOV, max 15 MB)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  imageUrl: { type: 'string' },
                  media: { type: 'string', format: 'binary', description: 'Image (5 MB) or video (15 MB)' },
                  image: { type: 'string', format: 'binary', description: 'Alias for image upload' },
                  video: { type: 'string', format: 'binary', description: 'Alias for video upload' },
                },
              },
            },
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  text: { type: 'string', example: 'Hello SocialPlanet!' },
                  imageUrl: { type: 'string', example: '' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Post created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Post' },
              },
            },
          },
          400: { description: 'Neither text nor image provided' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/v1/posts/{id}/like': {
      put: {
        tags: ['Posts'],
        summary: 'Atomically toggle like for the authenticated user',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: {
            description: 'Updated post',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Post' },
              },
            },
          },
          400: { description: 'Invalid post ID' },
          401: { description: 'Unauthorized' },
          404: { description: 'Post not found' },
        },
      },
    },
    '/api/v1/posts/{id}/comment': {
      post: {
        tags: ['Posts'],
        summary: 'Atomically add a comment to a post',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', example: 'Awesome post!' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Updated post with the new comment',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Post' },
              },
            },
          },
          400: { description: 'Invalid post ID or empty comment' },
          401: { description: 'Unauthorized' },
          404: { description: 'Post not found' },
        },
      },
    },
    '/api/v1/posts/{id}/comment/{commentId}': {
      delete: {
        tags: ['Posts'],
        summary: 'Delete a comment (allowed for comment author or post author)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          {
            name: 'commentId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: { description: 'Updated post without the deleted comment' },
          400: { description: 'Invalid ID' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
          404: { description: 'Post or comment not found' },
        },
      },
    },
    '/api/v1/posts/{id}': {
      get: {
        tags: ['Posts'],
        summary: 'Get a single post by ID (shareable permalink)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'Post returned',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Post' },
              },
            },
          },
          400: { description: 'Invalid post ID' },
          404: { description: 'Post not found' },
        },
      },
      put: {
        tags: ['Posts'],
        summary: 'Edit a post caption/text (author only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', example: 'Updated caption!' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Updated post',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Post' },
              },
            },
          },
          400: { description: 'Invalid post ID or empty post' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
          404: { description: 'Post not found' },
        },
      },
      delete: {
        tags: ['Posts'],
        summary: 'Delete a post (author only) and clean up its Cloudinary image',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: { description: 'Post deleted successfully' },
          400: { description: 'Invalid post ID' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden — not the post author' },
          404: { description: 'Post not found' },
        },
      },
    },
  },
};

export default swaggerSpec;
