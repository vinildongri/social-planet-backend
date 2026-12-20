import mongoose from 'mongoose';
import Post from '../models/Post.js';
import {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} from '../config/cloudinary.js';
import { MAX_IMAGE_BYTES } from '../middleware/upload.js';

const VIDEO_URL_PATTERN = /\.(mp4|webm|mov)(\?.*)?$/i;

const getUploadedFile = (req) => {
  if (req.file) {
    return req.file;
  }
  const files = req.files || {};
  return files.media?.[0] || files.image?.[0] || files.video?.[0] || null;
};

const inferMediaTypeFromUrl = (url) => {
  if (!url) {
    return '';
  }
  if (url.startsWith('data:video/') || VIDEO_URL_PATTERN.test(url)) {
    return 'video';
  }
  return 'image';
};

/**
 * Escape special regex characters so user search input is matched literally.
 */
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Attach computed likesCount/commentsCount on lean query results.
 */
const withCounts = (post) => ({
  ...post,
  likesCount: Array.isArray(post.likes) ? post.likes.length : 0,
  commentsCount: Array.isArray(post.comments) ? post.comments.length : 0,
});

/**
 * Encode a stable pagination cursor from { createdAt, _id }.
 */
const encodeCursor = (post) => {
  const payload = {
    createdAt: new Date(post.createdAt).toISOString(),
    id: String(post._id),
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
};

/**
 * Decode and validate an opaque cursor string. Returns null on invalid input.
 */
const decodeCursor = (cursor) => {
  try {
    const parsed = JSON.parse(
      Buffer.from(String(cursor), 'base64url').toString('utf8')
    );
    const date = new Date(parsed.createdAt);
    if (
      Number.isNaN(date.getTime()) ||
      !mongoose.Types.ObjectId.isValid(parsed.id)
    ) {
      return null;
    }
    return {
      createdAt: date,
      id: new mongoose.Types.ObjectId(parsed.id),
    };
  } catch {
    return null;
  }
};

/**
 * @desc    Get paginated feed of posts (supports cursor & offset pagination, sorting, search, username)
 * @route   GET /api/v1/posts
 * @access  Public
 */
export const getPosts = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const sortOption = req.query.sort || 'latest';
    const search = (req.query.search || '').trim();
    const username = (req.query.username || '').trim().toLowerCase();
    const cursorParam =
      typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';

    const filter = {};

    if (username) {
      filter.authorUsername = username;
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [
        { text: regex },
        { authorUsername: regex },
        { authorName: regex },
      ];
    }

    const totalPosts = await Post.countDocuments(filter);
    const totalPages = Math.ceil(totalPosts / limit);

    let posts;
    let hasMore;
    let nextCursor = null;

    if (sortOption === 'mostLiked' || sortOption === 'mostCommented') {
      const skip = (page - 1) * limit;
      const primarySort =
        sortOption === 'mostLiked'
          ? { likesCount: -1, createdAt: -1, _id: -1 }
          : { commentsCount: -1, createdAt: -1, _id: -1 };

      posts = await Post.aggregate([
        { $match: filter },
        {
          $addFields: {
            likesCount: { $size: { $ifNull: ['$likes', []] } },
            commentsCount: { $size: { $ifNull: ['$comments', []] } },
          },
        },
        { $sort: primarySort },
        { $skip: skip },
        { $limit: limit },
      ]);
      hasMore = page < totalPages;
    } else if (cursorParam) {
      // Cursor-based pagination (O(log n) index seek, immune to duplicate/skipped posts on live feeds)
      const decoded = decodeCursor(cursorParam);
      if (!decoded) {
        return res.status(400).json({ message: 'Invalid cursor parameter.' });
      }

      const cursorCondition = {
        $or: [
          { createdAt: { $lt: decoded.createdAt } },
          { createdAt: decoded.createdAt, _id: { $lt: decoded.id } },
        ],
      };

      const query =
        Object.keys(filter).length > 0
          ? { $and: [filter, cursorCondition] }
          : cursorCondition;

      const rawPosts = await Post.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .lean();

      hasMore = rawPosts.length > limit;
      const sliced = hasMore ? rawPosts.slice(0, limit) : rawPosts;
      posts = sliced.map(withCounts);
      nextCursor =
        hasMore && posts.length > 0 ? encodeCursor(posts[posts.length - 1]) : null;
    } else {
      // Default offset load for sort=latest; also returns nextCursor so clients can switch to cursor mode
      const skip = (page - 1) * limit;
      const rawPosts = await Post.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

      posts = rawPosts.map(withCounts);
      hasMore = page < totalPages;
      nextCursor =
        hasMore && posts.length > 0 ? encodeCursor(posts[posts.length - 1]) : null;
    }

    return res.status(200).json({
      posts,
      currentPage: page,
      totalPages,
      totalPosts,
      hasMore,
      nextCursor,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Create a new post (requires at least text OR image)
 * @route   POST /api/v1/posts
 * @access  Protected
 */
export const createPost = async (req, res, next) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    let imageUrl =
      typeof req.body.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    let imagePublicId = '';
    let mediaType = inferMediaTypeFromUrl(imageUrl);

    const file = getUploadedFile(req);

    // Handle multipart image/video upload via multer memoryStorage (Render-safe)
    if (file && file.buffer) {
      const isVideo = Boolean(file.mimetype && file.mimetype.startsWith('video/'));

      if (!isVideo && file.size > MAX_IMAGE_BYTES) {
        return res.status(400).json({
          message: 'Image size exceeds the 5 MB limit.',
        });
      }

      if (isCloudinaryConfigured()) {
        const uploaded = await uploadBufferToCloudinary(
          file.buffer,
          'socialplanet/posts',
          isVideo ? 'video' : 'image'
        );
        imageUrl = uploaded.url;
        imagePublicId = uploaded.publicId;
        mediaType = isVideo ? 'video' : 'image';
      } else if (isVideo) {
        return res.status(400).json({
          message:
            'Video uploads require Cloudinary configuration on the server.',
        });
      } else {
        // Fallback to base64 data URI for images when Cloudinary env vars are not configured
        const base64Data = file.buffer.toString('base64');
        imageUrl = `data:${file.mimetype};base64,${base64Data}`;
        mediaType = 'image';
      }
    }

    if (!text && !imageUrl) {
      return res.status(400).json({
        message: 'A post must contain either text, an image, or a video.',
      });
    }

    const post = await Post.create({
      authorId: req.user._id,
      authorName: req.user.name,
      authorUsername: req.user.username,
      authorProfilePic: req.user.profilePicUrl || '',
      text,
      imageUrl,
      imagePublicId,
      mediaType,
    });

    return res.status(201).json(post);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Atomically toggle like on a post for the logged-in user (race-condition safe)
 * @route   PUT /api/v1/posts/:id/like
 * @access  Protected
 */
export const toggleLike = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid post ID format.' });
    }

    // Step 1: Try atomic unlike if this user already liked the post
    let updatedPost = await Post.findOneAndUpdate(
      { _id: id, 'likes.userId': req.user._id },
      { $pull: { likes: { userId: req.user._id } } },
      { new: true }
    );

    // Step 2: Otherwise atomically add like only if user is not already present
    if (!updatedPost) {
      updatedPost = await Post.findOneAndUpdate(
        { _id: id, 'likes.userId': { $ne: req.user._id } },
        {
          $push: {
            likes: {
              userId: req.user._id,
              username: req.user.username,
            },
          },
        },
        { new: true }
      );
    }

    // Step 3: If neither matched, either the post doesn't exist or a concurrent request flipped it
    if (!updatedPost) {
      const existing = await Post.findById(id);
      if (!existing) {
        return res.status(404).json({ message: 'Post not found.' });
      }
      updatedPost = existing;
    }

    return res.status(200).json(updatedPost);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Atomically add a comment to a post (race-condition safe)
 * @route   POST /api/v1/posts/:id/comment
 * @access  Protected
 */
export const addComment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid post ID format.' });
    }

    if (!text) {
      return res.status(400).json({ message: 'Comment text cannot be empty.' });
    }

    const updatedPost = await Post.findByIdAndUpdate(
      id,
      {
        $push: {
          comments: {
            userId: req.user._id,
            username: req.user.username,
            text,
            createdAt: new Date(),
          },
        },
      },
      { new: true, runValidators: true }
    );

    if (!updatedPost) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    return res.status(201).json(updatedPost);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Get a single post by ID (shareable permalink)
 * @route   GET /api/v1/posts/:id
 * @access  Public
 */
export const getPostById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid post ID format.' });
    }

    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    return res.status(200).json(post);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Edit a post's caption/text (author only)
 * @route   PUT /api/v1/posts/:id
 * @access  Protected
 */
export const updatePost = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid post ID format.' });
    }

    if (typeof req.body.text !== 'string') {
      return res.status(400).json({ message: 'Post text must be a string.' });
    }

    const text = req.body.text.trim();
    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    if (post.authorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: 'Forbidden. You can only edit your own posts.',
      });
    }

    if (!text && !post.imageUrl) {
      return res.status(400).json({
        message: 'A post must contain either text, an image, or a video.',
      });
    }

    post.text = text;
    await post.save();

    return res.status(200).json(post);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Delete a comment (allowed for comment author OR post author)
 * @route   DELETE /api/v1/posts/:id/comment/:commentId
 * @access  Protected
 */
export const deleteComment = async (req, res, next) => {
  try {
    const { id, commentId } = req.params;

    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(commentId)
    ) {
      return res.status(400).json({ message: 'Invalid post or comment ID.' });
    }

    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    const comment = post.comments.find((c) => c._id.toString() === commentId);
    if (!comment) {
      return res.status(404).json({ message: 'Comment not found.' });
    }

    const currentUserId = req.user._id.toString();
    const isCommentAuthor = comment.userId.toString() === currentUserId;
    const isPostAuthor = post.authorId.toString() === currentUserId;

    if (!isCommentAuthor && !isPostAuthor) {
      return res.status(403).json({
        message:
          'Forbidden. Only the comment author or post author can delete this comment.',
      });
    }

    const updatedPost = await Post.findByIdAndUpdate(
      id,
      { $pull: { comments: { _id: commentId } } },
      { new: true }
    );

    return res.status(200).json(updatedPost);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Delete a post (author only) and remove its image from Cloudinary
 * @route   DELETE /api/v1/posts/:id
 * @access  Protected
 */
export const deletePost = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid post ID format.' });
    }

    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    if (post.authorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: 'Forbidden. You can only delete your own posts.',
      });
    }

    const publicIdToDelete = post.imagePublicId;
    const resourceType = post.mediaType === 'video' ? 'video' : 'image';
    await post.deleteOne();

    // Best-effort cleanup of stored Cloudinary image/video asset
    if (publicIdToDelete) {
      await deleteFromCloudinary(publicIdToDelete, resourceType);
    }

    return res.status(200).json({
      message: 'Post deleted successfully.',
      id: post._id,
    });
  } catch (error) {
    return next(error);
  }
};
