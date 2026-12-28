import mongoose, { Document, type Model, Schema, Types } from 'mongoose';

export type LegalDocumentType =
  | 'judgment'
  | 'statute'
  | 'contract'
  | 'regulation'
  | 'brief'
  | 'other';

export type ProcessingStatus =
  | 'uploaded'
  | 'extracting'
  | 'chunking'
  | 'indexing'
  | 'ready'
  | 'failed';

export type IndexSyncState = 'pending' | 'indexed' | 'failed';

export interface DocumentPage {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface ImportantSection {
  heading: string;
  pageNumber: number;
  snippet: string;
}

export interface DocumentIntelligence {
  summary?: string;
  keyConcepts: string[];
  importantSections: ImportantSection[];
  statutesReferenced: string[];
  parties: string[];
  analysisMode: 'extractive' | 'gemini';
  analyzedAt?: Date;
}

export interface ILegalDocument extends Document {
  ownerId: Types.ObjectId;
  title: string;
  originalFilename: string;
  storedFilename: string;
  fileSizeBytes: number;
  fileHash: string;
  mimeType: string;
  documentType: LegalDocumentType;
  jurisdiction?: string;
  court?: string;
  caseCitation?: string;
  decisionDate?: string;
  processingStatus: ProcessingStatus;
  processingError?: string;
  indexStatus: {
    lexical: IndexSyncState;
    vector: IndexSyncState;
  };
  pageCount: number;
  wordCount: number;
  chunkCount: number;
  pages: DocumentPage[];
  intelligence: DocumentIntelligence;
  createdAt: Date;
  updatedAt: Date;
}

const documentPageSchema = new Schema<DocumentPage>(
  {
    pageNumber: { type: Number, required: true, min: 1 },
    text: { type: String, default: '' },
    charCount: { type: Number, default: 0 }
  },
  { _id: false }
);

const importantSectionSchema = new Schema<ImportantSection>(
  {
    heading: { type: String, required: true, maxlength: 200 },
    pageNumber: { type: Number, required: true, min: 1 },
    snippet: { type: String, required: true, maxlength: 500 }
  },
  { _id: false }
);

const legalDocumentSchema = new Schema<ILegalDocument>(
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
      maxlength: 250
    },
    originalFilename: {
      type: String,
      required: true,
      maxlength: 255
    },
    storedFilename: {
      type: String,
      required: true,
      maxlength: 255
    },
    fileSizeBytes: {
      type: Number,
      required: true,
      min: 1
    },
    fileHash: {
      type: String,
      required: true,
      index: true
    },
    mimeType: {
      type: String,
      required: true,
      default: 'application/pdf'
    },
    documentType: {
      type: String,
      enum: ['judgment', 'statute', 'contract', 'regulation', 'brief', 'other'],
      default: 'other',
      index: true
    },
    jurisdiction: {
      type: String,
      trim: true,
      maxlength: 120,
      index: true
    },
    court: {
      type: String,
      trim: true,
      maxlength: 160
    },
    caseCitation: {
      type: String,
      trim: true,
      maxlength: 160
    },
    decisionDate: {
      type: String,
      trim: true,
      maxlength: 64
    },
    processingStatus: {
      type: String,
      enum: ['uploaded', 'extracting', 'chunking', 'indexing', 'ready', 'failed'],
      default: 'uploaded',
      index: true
    },
    processingError: {
      type: String,
      maxlength: 1000
    },
    indexStatus: {
      lexical: {
        type: String,
        enum: ['pending', 'indexed', 'failed'],
        default: 'pending'
      },
      vector: {
        type: String,
        enum: ['pending', 'indexed', 'failed'],
        default: 'pending'
      }
    },
    pageCount: {
      type: Number,
      default: 0
    },
    wordCount: {
      type: Number,
      default: 0
    },
    chunkCount: {
      type: Number,
      default: 0
    },
    pages: {
      type: [documentPageSchema],
      default: []
    },
    intelligence: {
      summary: { type: String },
      keyConcepts: { type: [String], default: [] },
      importantSections: { type: [importantSectionSchema], default: [] },
      statutesReferenced: { type: [String], default: [] },
      parties: { type: [String], default: [] },
      analysisMode: {
        type: String,
        enum: ['extractive', 'gemini'],
        default: 'extractive'
      },
      analyzedAt: { type: Date }
    }
  },
  {
    timestamps: true
  }
);

legalDocumentSchema.index({ ownerId: 1, createdAt: -1 });
legalDocumentSchema.index({ ownerId: 1, title: 'text' });

export const LegalDocumentModel: Model<ILegalDocument> =
  (mongoose.models.LegalDocument as Model<ILegalDocument> | undefined) ||
  mongoose.model<ILegalDocument>('LegalDocument', legalDocumentSchema);
