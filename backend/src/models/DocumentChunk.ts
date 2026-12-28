import mongoose, { Document, type Model, Schema, Types } from 'mongoose';
import type { LegalDocumentType } from './LegalDocument.js';

export interface IDocumentChunk extends Document {
  documentId: Types.ObjectId;
  ownerId: Types.ObjectId;
  documentTitle: string;
  documentType: LegalDocumentType;
  jurisdiction?: string;
  chunkIndex: number;
  pageNumber: number;
  pageStart: number;
  pageEnd: number;
  sectionHeading?: string;
  text: string;
  tokenEstimate: number;
  charStart: number;
  charEnd: number;
  embedding?: number[];
  embeddingModel?: string;
  embeddingDimensions?: number;
  createdAt: Date;
}

const documentChunkSchema = new Schema<IDocumentChunk>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'LegalDocument',
      required: true,
      index: true
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    documentTitle: {
      type: String,
      required: true,
      maxlength: 250
    },
    documentType: {
      type: String,
      enum: ['judgment', 'statute', 'contract', 'regulation', 'brief', 'other'],
      default: 'other'
    },
    jurisdiction: {
      type: String,
      maxlength: 120
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0
    },
    pageNumber: {
      type: Number,
      required: true,
      min: 1
    },
    pageStart: {
      type: Number,
      required: true,
      min: 1
    },
    pageEnd: {
      type: Number,
      required: true,
      min: 1
    },
    sectionHeading: {
      type: String,
      maxlength: 200
    },
    text: {
      type: String,
      required: true
    },
    tokenEstimate: {
      type: Number,
      required: true,
      min: 1
    },
    charStart: {
      type: Number,
      required: true,
      min: 0
    },
    charEnd: {
      type: Number,
      required: true,
      min: 0
    },
    embedding: {
      type: [Number],
      select: false
    },
    embeddingModel: {
      type: String
    },
    embeddingDimensions: {
      type: Number
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

documentChunkSchema.index({ ownerId: 1, documentId: 1, chunkIndex: 1 }, { unique: true });
documentChunkSchema.index({ text: 'text', sectionHeading: 'text', documentTitle: 'text' });

export const DocumentChunkModel: Model<IDocumentChunk> =
  (mongoose.models.DocumentChunk as Model<IDocumentChunk> | undefined) ||
  mongoose.model<IDocumentChunk>('DocumentChunk', documentChunkSchema);
