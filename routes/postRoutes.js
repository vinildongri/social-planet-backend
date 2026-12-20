import express from 'express';
import {
  getPosts,
  getPostById,
  createPost,
  updatePost,
  toggleLike,
  addComment,
  deleteComment,
  deletePost,
} from '../controllers/postController.js';
import { protect } from '../middleware/auth.js';
import { uploadPostMedia } from '../middleware/upload.js';

const router = express.Router();

// Public feed & single post permalink
router.get('/', getPosts);
router.get('/:id', getPostById);

// Protected actions
router.post('/', protect, uploadPostMedia, createPost);
router.put('/:id', protect, updatePost);
router.put('/:id/like', protect, toggleLike);
router.post('/:id/comment', protect, addComment);
router.delete('/:id/comment/:commentId', protect, deleteComment);
router.delete('/:id', protect, deletePost);

export default router;
