import mongoose from 'mongoose';
import Post from '../models/Post.js';
import {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
} from '../config/cloudinary.js';

/**
 * Escape special regex characters so user search input is matched literally.
 */
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @desc    Get paginated feed of posts with sorting, search, and username filtering
 * @route   GET /api/posts
 * @access  Public
 */
export const getPosts = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const skip = (page - 1) * limit;
    const sortOption = req.query.sort || 'latest';
    const search = (req.query.search || '').trim();
    const username = (req.query.username || '').trim().toLowerCase();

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

    if (sortOption === 'mostLiked' || sortOption === 'mostCommented') {
      const primarySort =
        sortOption === 'mostLiked'
          ? { likesCount: -1, createdAt: -1 }
          : { commentsCount: -1, createdAt: -1 };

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
    } else {
      // Default: sort by latest using the createdAt index
      const rawPosts = await Post.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

      // Attach computed counts so lean feed responses match aggregation/virtual shape
      posts = rawPosts.map((post) => ({
        ...post,
        likesCount: Array.isArray(post.likes) ? post.likes.length : 0,
        commentsCount: Array.isArray(post.comments) ? post.comments.length : 0,
      }));
    }

    return res.status(200).json({
      posts,
      currentPage: page,
      totalPages,
      totalPosts,
      hasMore: page < totalPages,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Create a new post (requires at least text OR image)
 * @route   POST /api/posts
 * @access  Protected
 */
export const createPost = async (req, res, next) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    let imageUrl =
      typeof req.body.imageUrl === 'string' ? req.body.imageUrl.trim() : '';

    // Handle multipart file upload via multer memoryStorage (Render-safe)
    if (req.file && req.file.buffer) {
      if (isCloudinaryConfigured()) {
        imageUrl = await uploadBufferToCloudinary(req.file.buffer);
      } else {
        // Fallback to base64 data URI when Cloudinary env vars are not configured
        const base64Data = req.file.buffer.toString('base64');
        imageUrl = `data:${req.file.mimetype};base64,${base64Data}`;
      }
    }

    if (!text && !imageUrl) {
      return res.status(400).json({
        message: 'A post must contain either text or an image.',
      });
    }

    const post = await Post.create({
      authorId: req.user._id,
      authorName: req.user.name,
      authorUsername: req.user.username,
      text,
      imageUrl,
    });

    return res.status(201).json(post);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Toggle like on a post for the logged-in user
 * @route   PUT /api/posts/:id/like
 * @access  Protected
 */
export const toggleLike = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid post ID format.' });
    }

    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    const userIdStr = req.user._id.toString();
    const existingIndex = post.likes.findIndex(
      (like) => like.userId.toString() === userIdStr
    );

    if (existingIndex !== -1) {
      post.likes.splice(existingIndex, 1);
    } else {
      post.likes.push({
        userId: req.user._id,
        username: req.user.username,
      });
    }

    await post.save();

    return res.status(200).json(post);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Add a comment to a post
 * @route   POST /api/posts/:id/comment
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

    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    post.comments.push({
      userId: req.user._id,
      username: req.user.username,
      text,
      createdAt: new Date(),
    });

    await post.save();

    return res.status(201).json(post);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Delete a post (author only)
 * @route   DELETE /api/posts/:id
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

    await post.deleteOne();

    return res.status(200).json({
      message: 'Post deleted successfully.',
      id: post._id,
    });
  } catch (error) {
    return next(error);
  }
};
