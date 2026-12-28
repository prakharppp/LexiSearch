import mongoose, { Document, type Model, Schema } from 'mongoose';

export type UserRole = 'researcher' | 'admin';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organization?: string;
  lastLoginAt?: Date;
  createdAt: Date;
}

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  organization?: string;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  toPublicJSON(): PublicUser;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254
    },
    passwordHash: {
      type: String,
      required: true,
      select: false
    },
    role: {
      type: String,
      enum: ['researcher', 'admin'],
      default: 'researcher'
    },
    organization: {
      type: String,
      trim: true,
      maxlength: 120
    },
    lastLoginAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

userSchema.methods.toPublicJSON = function toPublicJSON(this: IUser): PublicUser {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    role: this.role,
    organization: this.organization,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt
  };
};

export const UserModel: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) || mongoose.model<IUser>('User', userSchema);
