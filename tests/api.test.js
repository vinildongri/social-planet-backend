import test, { describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';

// Ensure deterministic test env BEFORE importing app
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_access_secret_key_for_unit_tests';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_for_unit_tests';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-key';
process.env.CLOUDINARY_API_SECRET = 'test-secret';

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { default: Post } = await import('../models/Post.js');
const { cloudinary } = await import('../config/cloudinary.js');
const {
  validateName,
  validateUsername,
  validateEmail,
  validatePassword,
} = await import('../utils/validators.js');

const sha256 = (value) =>
  crypto.createHash('sha256').update(String(value)).digest('hex');

const makeSelectQuery = (result) => ({
  select: async () => result,
});

const makeLeanFindChain = (result) => ({
  sort() {
    return this;
  },
  skip() {
    return this;
  },
  limit() {
    return this;
  },
  lean: async () => result,
});

const extractRefreshCookie = (setCookieHeader) => {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = cookies.find((c) => c.startsWith('refreshToken='));
  return match ? match.split(';')[0] : null;
};

describe('Schema & Strict 2-Collection Constraint', () => {
  test('uses strictly users and posts collections', () => {
    assert.equal(User.collection.name, 'users');
    assert.equal(Post.collection.name, 'posts');
  });

  test('User.toJSON strips password, OTPs, and refreshTokenHash', () => {
    const user = new User({
      name: 'Aarav Sharma',
      username: 'aarav_sharma',
      email: 'aarav.sharma@gmail.com',
      password: 'StrongP@ss1',
      otp: 'hash1',
      otpExpires: new Date(),
      resetOtp: 'hash2',
      resetOtpExpires: new Date(),
      refreshTokenHash: 'hash3',
    });
    const json = user.toJSON();
    assert.equal(json.isVerified, false);
    for (const secret of [
      'password',
      'otp',
      'otpExpires',
      'resetOtp',
      'resetOtpExpires',
      'refreshTokenHash',
    ]) {
      assert.equal(secret in json, false, `${secret} should not be exposed`);
    }
  });
});

describe('Security Headers, CORS, Health & Swagger Docs', () => {
  test('GET /api/health returns ok with Helmet & rate-limit headers', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok' });
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(res.headers['ratelimit']);
  });

  test('CORS allows deployed Vercel origin and rejects unknown origins', async () => {
    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://social-planet-nine.vercel.app');
    assert.equal(allowed.status, 200);
    assert.equal(
      allowed.headers['access-control-allow-origin'],
      'https://social-planet-nine.vercel.app'
    );

    const blocked = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil-site.example');
    assert.equal(blocked.status, 403);
  });

  test('GET /api/docs.json exposes OpenAPI 3.0 spec with all routes', async () => {
    const res = await request(app).get('/api/docs.json');
    assert.equal(res.status, 200);
    assert.equal(res.body.openapi, '3.0.3');
    for (const pathKey of [
      '/api/health',
      '/api/v1/auth/signup',
      '/api/v1/auth/verify-otp',
      '/api/v1/auth/resend-otp',
      '/api/v1/auth/login',
      '/api/v1/auth/refresh',
      '/api/v1/auth/logout',
      '/api/v1/auth/forgot-password',
      '/api/v1/auth/reset-password',
      '/api/v1/auth/profile',
      '/api/v1/auth/users/{username}',
      '/api/v1/auth/profile-pic',
      '/api/v1/auth/me',
      '/api/v1/posts',
      '/api/v1/posts/{id}/like',
      '/api/v1/posts/{id}/comment',
      '/api/v1/posts/{id}/comment/{commentId}',
      '/api/v1/posts/{id}',
    ]) {
      assert.ok(res.body.paths[pathKey], `Missing OpenAPI path: ${pathKey}`);
    }
  });

  test('GET /api/docs/ serves Swagger UI HTML', async () => {
    const res = await request(app).get('/api/docs/');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /html/);
  });

  test('unknown route returns 404 JSON', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    assert.equal(res.status, 404);
    assert.match(res.body.message, /Route not found/);
  });
});

describe('Strict Production Validators', () => {
  test('validates names, usernames, real emails, and strong passwords', () => {
    assert.equal(validateName('Aarav Sharma'), null);
    assert.notEqual(validateName('A'), null);

    assert.equal(validateUsername('aarav_01'), null);
    assert.notEqual(validateUsername('.aarav'), null);
    assert.notEqual(validateUsername('ab'), null);

    assert.equal(validateEmail('aarav.sharma@gmail.com'), null);
    assert.notEqual(validateEmail('vinil@example.com'), null);
    assert.notEqual(validateEmail('bot@mailinator.com'), null);

    assert.equal(validatePassword('StrongP@ss1'), null);
    assert.notEqual(validatePassword('password123'), null);
  });
});

describe('Auth Flows (OTP, Refresh Rotation, Logout, Password Reset)', () => {
  let originals;

  beforeEach(() => {
    originals = {
      userFindOne: User.findOne,
      userFindById: User.findById,
      userFindByIdAndUpdate: User.findByIdAndUpdate,
    };
  });

  afterEach(() => {
    User.findOne = originals.userFindOne;
    User.findById = originals.userFindById;
    User.findByIdAndUpdate = originals.userFindByIdAndUpdate;
  });

  test('POST /api/v1/auth/signup rejects weak password and test domains', async () => {
    const weak = await request(app).post('/api/v1/auth/signup').send({
      name: 'Aarav Sharma',
      email: 'aarav.sharma@gmail.com',
      password: 'password123',
    });
    assert.equal(weak.status, 400);

    const blocked = await request(app).post('/api/v1/auth/signup').send({
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'StrongP@ss1',
    });
    assert.equal(blocked.status, 400);
  });

  test('POST /api/v1/auth/login blocks unverified users with 403', async () => {
    const userDoc = {
      _id: new mongoose.Types.ObjectId(),
      name: 'Aarav Sharma',
      username: 'aarav_sharma',
      email: 'aarav.sharma@gmail.com',
      isVerified: false,
      comparePassword: async () => true,
      toJSON() {
        return { _id: this._id, email: this.email, isVerified: false };
      },
    };
    User.findOne = () => makeSelectQuery(userDoc);

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@gmail.com',
      password: 'StrongP@ss1',
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.requiresVerification, true);
  });

  test('login issues access token + HttpOnly refresh cookie; refresh rotates & detects reuse', async () => {
    const userId = new mongoose.Types.ObjectId();
    const userDoc = {
      _id: userId,
      name: 'Aarav Sharma',
      username: 'aarav_sharma',
      email: 'aarav.sharma@gmail.com',
      isVerified: true,
      refreshTokenHash: null,
      comparePassword: async () => true,
      save: async function save() {
        return this;
      },
      toJSON() {
        return {
          _id: String(this._id),
          name: this.name,
          username: this.username,
          email: this.email,
          isVerified: this.isVerified,
        };
      },
    };

    User.findOne = () => makeSelectQuery(userDoc);
    User.findById = () => makeSelectQuery(userDoc);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@gmail.com',
      password: 'StrongP@ss1',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    const firstCookie = extractRefreshCookie(loginRes.headers['set-cookie']);
    assert.ok(firstCookie);
    assert.match(loginRes.headers['set-cookie'][0], /HttpOnly/i);

    // Refresh cookie cannot be used as Bearer access token
    const refreshJwt = firstCookie.split('=')[1];
    const misuse = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshJwt}`);
    assert.equal(misuse.status, 401);

    // Valid refresh rotates cookie and returns a new access token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie);
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.body.token);
    const secondCookie = extractRefreshCookie(refreshRes.headers['set-cookie']);
    assert.ok(secondCookie);
    assert.notEqual(secondCookie, firstCookie);

    // Replaying the old (rotated) refresh cookie triggers reuse detection & revokes session
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie);
    assert.equal(replayRes.status, 401);
    assert.equal(userDoc.refreshTokenHash, null);
  });

  test('POST /api/v1/auth/logout clears cookie and revokes stored hash', async () => {
    const userId = new mongoose.Types.ObjectId();
    const refreshToken = jwt.sign(
      { id: String(userId), type: 'refresh', jti: 'jti-logout' },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: '7d' }
    );

    let clearedId = null;
    let clearedUpdate = null;
    User.findByIdAndUpdate = async (id, update) => {
      clearedId = id;
      clearedUpdate = update;
      return null;
    };

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', `refreshToken=${refreshToken}`);
    assert.equal(res.status, 200);
    assert.equal(clearedId, String(userId));
    assert.deepEqual(clearedUpdate, { $set: { refreshTokenHash: null } });
    assert.match(res.headers['set-cookie'][0], /refreshToken=;/);
  });

  test('POST /api/v1/auth/forgot-password returns generic 200 for unknown email', async () => {
    User.findOne = async () => null;

    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody.here@gmail.com' });
    assert.equal(res.status, 200);
    assert.match(res.body.message, /If an account with that email exists/);
  });

  test('POST /api/v1/auth/reset-password validates input and resets password with valid OTP', async () => {
    const badOtp = await request(app).post('/api/v1/auth/reset-password').send({
      email: 'aarav.sharma@gmail.com',
      otp: '12ab',
      newPassword: 'NewStrongP@ss2',
    });
    assert.equal(badOtp.status, 400);

    const weakPw = await request(app).post('/api/v1/auth/reset-password').send({
      email: 'aarav.sharma@gmail.com',
      otp: '123456',
      newPassword: 'weak',
    });
    assert.equal(weakPw.status, 400);

    const userDoc = {
      email: 'aarav.sharma@gmail.com',
      password: 'old-hashed-password',
      resetOtp: sha256('654321'),
      resetOtpExpires: new Date(Date.now() + 60_000),
      refreshTokenHash: 'active-session-hash',
      saved: false,
      async save() {
        this.saved = true;
        return this;
      },
    };
    User.findOne = () => makeSelectQuery(userDoc);

    const res = await request(app).post('/api/v1/auth/reset-password').send({
      email: 'aarav.sharma@gmail.com',
      otp: '654321',
      newPassword: 'NewStrongP@ss2',
    });
    assert.equal(res.status, 200);
    assert.equal(userDoc.saved, true);
    assert.equal(userDoc.password, 'NewStrongP@ss2');
    assert.equal(userDoc.resetOtp, null);
    assert.equal(userDoc.resetOtpExpires, null);
    assert.equal(userDoc.refreshTokenHash, null);
  });
});

describe('Posts (Cursor Pagination, Atomic Like/Comment, Cloudinary Cleanup)', () => {
  const userId = new mongoose.Types.ObjectId();
  const otherUserId = new mongoose.Types.ObjectId();
  let accessToken;
  let originals;

  beforeEach(() => {
    accessToken = jwt.sign(
      { id: String(userId), type: 'access' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );
    originals = {
      userFindById: User.findById,
      postCountDocuments: Post.countDocuments,
      postFind: Post.find,
      postFindById: Post.findById,
      postCreate: Post.create,
      postFindOneAndUpdate: Post.findOneAndUpdate,
      postFindByIdAndUpdate: Post.findByIdAndUpdate,
      cloudinaryDestroy: cloudinary.uploader.destroy,
    };

    User.findById = () =>
      makeSelectQuery({
        _id: userId,
        name: 'Aarav Sharma',
        username: 'aarav_sharma',
        email: 'aarav.sharma@gmail.com',
      });
  });

  afterEach(() => {
    User.findById = originals.userFindById;
    Post.countDocuments = originals.postCountDocuments;
    Post.find = originals.postFind;
    Post.findById = originals.postFindById;
    Post.create = originals.postCreate;
    Post.findOneAndUpdate = originals.postFindOneAndUpdate;
    Post.findByIdAndUpdate = originals.postFindByIdAndUpdate;
    cloudinary.uploader.destroy = originals.cloudinaryDestroy;
  });

  test('GET /api/v1/posts supports cursor pagination and returns nextCursor + counts', async () => {
    const p1 = {
      _id: new mongoose.Types.ObjectId(),
      authorUsername: 'aarav_sharma',
      text: 'Post 1',
      likes: [{ userId, username: 'aarav_sharma' }],
      comments: [],
      createdAt: new Date('2026-12-20T12:00:00.000Z'),
    };
    const p2 = {
      _id: new mongoose.Types.ObjectId(),
      authorUsername: 'aarav_sharma',
      text: 'Post 2',
      likes: [],
      comments: [],
      createdAt: new Date('2026-12-20T11:00:00.000Z'),
    };

    Post.countDocuments = async () => 2;
    Post.find = () => makeLeanFindChain([p1]);

    const first = await request(app).get('/api/v1/posts?limit=1');
    assert.equal(first.status, 200);
    assert.equal(first.body.hasMore, true);
    assert.equal(first.body.posts[0].likesCount, 1);
    assert.equal(first.body.posts[0].commentsCount, 0);
    assert.ok(first.body.nextCursor);

    // Next page using opaque cursor returns second post and sets hasMore: false
    let capturedQuery = null;
    Post.find = (query) => {
      capturedQuery = query;
      return makeLeanFindChain([p2]);
    };
    const second = await request(app).get(
      `/api/v1/posts?limit=1&cursor=${first.body.nextCursor}`
    );
    assert.equal(second.status, 200);
    assert.ok(capturedQuery.$or);
    assert.equal(second.body.hasMore, false);
    assert.equal(second.body.nextCursor, null);
    assert.equal(second.body.posts[0].text, 'Post 2');

    // Invalid cursor is rejected cleanly
    const invalid = await request(app).get('/api/v1/posts?cursor=not-a-cursor');
    assert.equal(invalid.status, 400);
  });

  test('POST /api/v1/posts enforces auth and requires text or image', async () => {
    const noAuth = await request(app)
      .post('/api/v1/posts')
      .send({ text: 'Hello' });
    assert.equal(noAuth.status, 401);

    const empty = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ text: '   ', imageUrl: '' });
    assert.equal(empty.status, 400);

    Post.create = async (data) => ({
      _id: new mongoose.Types.ObjectId(),
      ...data,
      likes: [],
      comments: [],
      likesCount: 0,
      commentsCount: 0,
    });

    const created = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ text: 'First text-only post' });
    assert.equal(created.status, 201);
    assert.equal(created.body.text, 'First text-only post');
  });

  test('PUT /api/v1/posts/:id/like toggles atomically with $pull and $push', async () => {
    const postId = new mongoose.Types.ObjectId();
    const calls = [];

    Post.findOneAndUpdate = async (_filter, update) => {
      calls.push(update);
      if (update.$pull) {
        return null; // Simulate user hasn't liked yet
      }
      return {
        _id: postId,
        likes: [{ userId, username: 'aarav_sharma' }],
        likesCount: 1,
      };
    };

    const res = await request(app)
      .put(`/api/v1/posts/${postId}/like`)
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.likesCount, 1);
    assert.ok(calls[0].$pull);
    assert.ok(calls[1].$push);
  });

  test('POST /api/v1/posts/:id/comment validates text and pushes atomically', async () => {
    const postId = new mongoose.Types.ObjectId();

    const empty = await request(app)
      .post(`/api/v1/posts/${postId}/comment`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ text: '   ' });
    assert.equal(empty.status, 400);

    let capturedUpdate = null;
    Post.findByIdAndUpdate = async (_id, update) => {
      capturedUpdate = update;
      return {
        _id: postId,
        comments: [update.$push.comments],
        commentsCount: 1,
      };
    };

    const res = await request(app)
      .post(`/api/v1/posts/${postId}/comment`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ text: 'Atomic comment!' });
    assert.equal(res.status, 201);
    assert.equal(capturedUpdate.$push.comments.text, 'Atomic comment!');
    assert.equal(capturedUpdate.$push.comments.username, 'aarav_sharma');
  });

  test('DELETE /api/v1/posts/:id forbids non-author and cleans up Cloudinary asset for author', async () => {
    const postId = new mongoose.Types.ObjectId();

    Post.findById = async () => ({
      _id: postId,
      authorId: otherUserId,
      imagePublicId: 'socialplanet/posts/pic1',
      deleteOne: async () => {},
    });

    const forbidden = await request(app)
      .delete(`/api/v1/posts/${postId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(forbidden.status, 403);

    let deletedPost = false;
    let destroyedPublicId = null;
    Post.findById = async () => ({
      _id: postId,
      authorId: userId,
      imagePublicId: 'socialplanet/posts/pic1',
      deleteOne: async () => {
        deletedPost = true;
      },
    });
    cloudinary.uploader.destroy = async (publicId) => {
      destroyedPublicId = publicId;
      return { result: 'ok' };
    };

    const ok = await request(app)
      .delete(`/api/v1/posts/${postId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(ok.status, 200);
    assert.equal(deletedPost, true);
    assert.equal(destroyedPublicId, 'socialplanet/posts/pic1');
  });

  test('DELETE /api/v1/posts/:id deletes Cloudinary video with resource_type=video', async () => {
    const postId = new mongoose.Types.ObjectId();
    let capturedOptions = null;

    Post.findById = async () => ({
      _id: postId,
      authorId: userId,
      imagePublicId: 'socialplanet/posts/vid1',
      mediaType: 'video',
      deleteOne: async () => {},
    });
    cloudinary.uploader.destroy = async (_publicId, options) => {
      capturedOptions = options;
      return { result: 'ok' };
    };

    const res = await request(app)
      .delete(`/api/v1/posts/${postId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(res.status, 200);
    assert.deepEqual(capturedOptions, { resource_type: 'video' });
  });

  test('PUT & DELETE /api/v1/auth/profile-pic sync posts and clean up Cloudinary', async () => {
    const origFindByIdAndUpdate = User.findByIdAndUpdate;
    const origUpdateMany = Post.updateMany;

    const syncedUpdates = [];
    const destroyed = [];

    User.findById = () =>
      makeSelectQuery({
        _id: userId,
        name: 'Aarav Sharma',
        username: 'aarav_sharma',
        email: 'aarav.sharma@gmail.com',
        profilePicUrl: 'https://res.cloudinary.com/demo/old.jpg',
        profilePicPublicId: 'socialplanet/avatars/old_pic',
      });
    User.findByIdAndUpdate = (_id, update) =>
      makeSelectQuery({
        toJSON: () => ({
          _id: String(userId),
          username: 'aarav_sharma',
          profilePicUrl: update.$set.profilePicUrl,
        }),
      });
    Post.updateMany = async (filter, update) => {
      syncedUpdates.push({ filter, update });
      return { modifiedCount: 1 };
    };
    cloudinary.uploader.destroy = async (publicId, options) => {
      destroyed.push({ publicId, options });
      return { result: 'ok' };
    };

    try {
      const putRes = await request(app)
        .put('/api/v1/auth/profile-pic')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ profilePicUrl: 'https://res.cloudinary.com/demo/new.jpg' });
      assert.equal(putRes.status, 200);
      assert.equal(
        putRes.body.user.profilePicUrl,
        'https://res.cloudinary.com/demo/new.jpg'
      );
      assert.deepEqual(syncedUpdates[0].update, {
        $set: { authorProfilePic: 'https://res.cloudinary.com/demo/new.jpg' },
      });
      assert.equal(destroyed[0].publicId, 'socialplanet/avatars/old_pic');

      const delRes = await request(app)
        .delete('/api/v1/auth/profile-pic')
        .set('Authorization', `Bearer ${accessToken}`);
      assert.equal(delRes.status, 200);
      assert.equal(delRes.body.user.profilePicUrl, '');
      assert.deepEqual(syncedUpdates[1].update, {
        $set: { authorProfilePic: '' },
      });
      assert.equal(destroyed[1].publicId, 'socialplanet/avatars/old_pic');
    } finally {
      User.findByIdAndUpdate = origFindByIdAndUpdate;
      Post.updateMany = origUpdateMany;
    }
  });

  test('DELETE /api/v1/posts/:id/comment/:commentId enforces comment/post author and pulls atomically', async () => {
    const postId = new mongoose.Types.ObjectId();
    const commentId = new mongoose.Types.ObjectId();
    const thirdUserId = new mongoose.Types.ObjectId();

    // Neither comment author nor post author -> 403
    Post.findById = async () => ({
      _id: postId,
      authorId: otherUserId,
      comments: [{ _id: commentId, userId: thirdUserId, text: 'hi' }],
    });

    const forbidden = await request(app)
      .delete(`/api/v1/posts/${postId}/comment/${commentId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(forbidden.status, 403);

    // Post author can delete someone else's comment
    let capturedPull = null;
    Post.findById = async () => ({
      _id: postId,
      authorId: userId,
      comments: [{ _id: commentId, userId: thirdUserId, text: 'hi' }],
    });
    Post.findByIdAndUpdate = async (_id, update) => {
      capturedPull = update;
      return { _id: postId, comments: [], commentsCount: 0 };
    };

    const ok = await request(app)
      .delete(`/api/v1/posts/${postId}/comment/${commentId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(ok.status, 200);
    assert.deepEqual(capturedPull, {
      $pull: { comments: { _id: String(commentId) } },
    });
  });

  test('PUT /api/v1/posts/:id edits caption (author only) and GET /api/v1/posts/:id returns post', async () => {
    const postId = new mongoose.Types.ObjectId();

    const postDoc = {
      _id: postId,
      authorId: userId,
      text: 'Old caption',
      imageUrl: '',
      async save() {
        return this;
      },
    };
    Post.findById = async () => postDoc;

    const getRes = await request(app).get(`/api/v1/posts/${postId}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.text, 'Old caption');

    const editRes = await request(app)
      .put(`/api/v1/posts/${postId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ text: 'New caption' });
    assert.equal(editRes.status, 200);
    assert.equal(postDoc.text, 'New caption');
  });
});
