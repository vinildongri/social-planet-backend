import express from 'express';
import {
  getPosts,
  createPost,
  toggleLike,
  addComment,
  deletePost,
} from '../controllers/postController.js';
import { protect } from '../middleware/auth.js';
import { uploadPostMedia } from '../middleware/upload.js';

const router = express.Router();

// Public feed with cursor/offset pagination, sorting, search, and username filtering
router.get('/', getPosts);

// Protected actions
router.post('/', protect, uploadPostMedia, createPost);
router.put('/:id/like', protect, toggleLike);
router.post('/:id/comment', protect, addComment);
router.delete('/:id', protect, deletePost);

export default router;
