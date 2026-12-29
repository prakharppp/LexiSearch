import mongoose, { Document, type Model, Schema, Types } from 'mongoose';

export interface VerifiedCitation {
  citationId: string;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  pageStart?: number;
  pageEnd?: number;
  sectionHeading?: string;
  quote: string;
  fullExcerpt?: string;
  quoteMatchMethod?: 'exact' | 'normalized' | 'token-overlap';
  verificationScope?: 'quote-only';
  relevanceReason: string;
  verified: boolean;
}

export interface CitationVerificationSummary {
  totalProposed: number;
  verifiedCount: number;
  rejectedCount: number;
  verificationNote?: string;
}

export interface ChatMessageRecord {
  role: 'user' | 'assistant';
  content: string;
  citations?: VerifiedCitation[];
  verificationSummary?: CitationVerificationSummary;
  insufficientEvidence?: boolean;
  confidenceNote?: string;
  retrievedChunkCount?: number;
  model?: string;
  totalTokens?: number;
  latencyMs?: number;
  createdAt: Date;
}

export interface IConversation extends Document {
  ownerId: Types.ObjectId;
  title: string;
  documentIds: Types.ObjectId[];
  messages: ChatMessageRecord[];
  createdAt: Date;
  updatedAt: Date;
}

const verifiedCitationSchema = new Schema<VerifiedCitation>(
  {
    citationId: { type: String, required: true },
    chunkId: { type: String, required: true },
    documentId: { type: String, required: true },
    documentTitle: { type: String, required: true },
    pageNumber: { type: Number, required: true, min: 1 },
    pageStart: { type: Number, min: 1 },
    pageEnd: { type: Number, min: 1 },
    sectionHeading: { type: String },
    quote: { type: String, required: true },
    fullExcerpt: { type: String },
    quoteMatchMethod: {
      type: String,
      enum: ['exact', 'normalized', 'token-overlap']
    },
    verificationScope: {
      type: String,
      enum: ['quote-only'],
      default: 'quote-only'
    },
    relevanceReason: { type: String, required: true },
    verified: { type: Boolean, required: true, default: true }
  },
  { _id: false }
);

const chatMessageSchema = new Schema<ChatMessageRecord>(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true
    },
    content: {
      type: String,
      required: true
    },
    citations: {
      type: [verifiedCitationSchema],
      default: undefined
    },
    verificationSummary: {
      totalProposed: { type: Number },
      verifiedCount: { type: Number },
      rejectedCount: { type: Number },
      verificationNote: { type: String }
    },
    insufficientEvidence: { type: Boolean },
    confidenceNote: { type: String },
    retrievedChunkCount: { type: Number },
    model: { type: String },
    totalTokens: { type: Number },
    latencyMs: { type: Number },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const conversationSchema = new Schema<IConversation>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180
    },
    documentIds: {
      type: [Schema.Types.ObjectId],
      default: []
    },
    messages: {
      type: [chatMessageSchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

conversationSchema.index({ ownerId: 1, updatedAt: -1 });

export const ConversationModel: Model<IConversation> =
  (mongoose.models.Conversation as Model<IConversation> | undefined) ||
  mongoose.model<IConversation>('Conversation', conversationSchema);
