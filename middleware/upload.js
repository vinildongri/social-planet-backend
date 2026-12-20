import multer from 'multer';

// Use memory storage so files never touch the local filesystem (Render-safe)
const storage = multer.memoryStorage();

const ALLOWED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB

const fileFilter = (_req, file, cb) => {
  const mime = file.mimetype || '';
  if (mime.startsWith('image/') || ALLOWED_VIDEO_TYPES.has(mime)) {
    cb(null, true);
  } else {
    const error = new Error(
      'Only image files and MP4/WebM/MOV videos are allowed.'
    );
    error.statusCode = 400;
    cb(error, false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_VIDEO_BYTES, // 15 MB ceiling (images further capped at 5 MB in controller)
  },
});

/**
 * Accept a single uploaded file from any of `media`, `image`, or `video` fields
 * so existing image-only clients and new media clients both work seamlessly.
 */
export const uploadPostMedia = upload.fields([
  { name: 'media', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'video', maxCount: 1 },
]);

const imageOnlyUpload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      const error = new Error('Profile picture must be an image file.');
      error.statusCode = 400;
      cb(error, false);
    }
  },
  limits: {
    fileSize: MAX_IMAGE_BYTES, // 5 MB max
  },
});

export const uploadProfilePic = imageOnlyUpload.fields([
  { name: 'profilePic', maxCount: 1 },
  { name: 'avatar', maxCount: 1 },
  { name: 'image', maxCount: 1 },
]);

export default upload;
