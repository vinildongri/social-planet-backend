import mongoose from 'mongoose';

// Embedded like subdocument (no separate likes collection)
const likeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    username: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

// Embedded comment subdocument (no separate comments collection)
const commentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  username: {
    type: String,
    required: true,
  },
  text: {
    type: String,
    required: [true, 'Comment text is required'],
    trim: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const postSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    authorName: {
      type: String,
      required: true,
      trim: true,
    },
    authorUsername: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    authorProfilePic: {
      type: String,
      default: '',
      trim: true,
    },
    text: {
      type: String,
      default: '',
      trim: true,
    },
    imageUrl: {
      type: String,
      default: '',
      trim: true,
    },
    // Cloudinary public_id stored for automatic asset cleanup on post delete
    imagePublicId: {
      type: String,
      default: '',
      trim: true,
    },
    // Media kind for imageUrl so frontend renders <img> or <video> cleanly
    mediaType: {
      type: String,
      enum: ['', 'image', 'video'],
      default: '',
    },
    likes: {
      type: [likeSchema],
      default: [],
    },
    comments: {
      type: [commentSchema],
      default: [],
    },
  },
  {
    collection: 'posts',
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual counts for total likes and comments (not persisted separately)
postSchema.virtual('likesCount').get(function getLikesCount() {
  return this.likes ? this.likes.length : 0;
});

postSchema.virtual('commentsCount').get(function getCommentsCount() {
  return this.comments ? this.comments.length : 0;
});

// Compound index on createdAt + _id for fast feed & cursor-based pagination
postSchema.index({ createdAt: -1, _id: -1 });
postSchema.index({ authorUsername: 1, createdAt: -1, _id: -1 });

const Post = mongoose.model('Post', postSchema);

export default Post;
