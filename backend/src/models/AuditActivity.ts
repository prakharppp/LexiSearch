import mongoose, { Document, type Model, Schema, Types } from 'mongoose';

export type ActivityActionType =
  | 'auth.register'
  | 'auth.login'
  | 'document.upload'
  | 'document.delete'
  | 'search.query'
  | 'chat.ask'
  | 'intelligence.analyze'
  | 'intelligence.compare';

export interface IAuditActivity extends Document {
  userId: Types.ObjectId;
  actionType: ActivityActionType;
  summary: string;
  queryText?: string;
  documentIds: Types.ObjectId[];
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const auditActivitySchema = new Schema<IAuditActivity>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    actionType: {
      type: String,
      required: true,
      index: true
    },
    summary: {
      type: String,
      required: true,
      maxlength: 500
    },
    queryText: {
      type: String,
      maxlength: 1000
    },
    documentIds: {
      type: [Schema.Types.ObjectId],
      default: []
    },
    metadata: {
      type: Schema.Types.Mixed
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

auditActivitySchema.index({ userId: 1, createdAt: -1 });

export const AuditActivityModel: Model<IAuditActivity> =
  (mongoose.models.AuditActivity as Model<IAuditActivity> | undefined) ||
  mongoose.model<IAuditActivity>('AuditActivity', auditActivitySchema);
