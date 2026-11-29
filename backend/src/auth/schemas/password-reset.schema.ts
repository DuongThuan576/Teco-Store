import {
  Prop,
  Schema,
  SchemaFactory,
} from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({
  collection: 'passwordResets',
  timestamps: true,
})
export class PasswordReset {
  @Prop({
    type: Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  userId: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    unique: true,
    select: false,
  })
  tokenHash: string;

  @Prop({
    type: Date,
    required: true,
  })
  expiresAt: Date;

  @Prop({
    type: Date,
    default: null,
  })
  usedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const PasswordResetSchema =
  SchemaFactory.createForClass(PasswordReset);

// MongoDB tự dọn token hết hạn
PasswordResetSchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 0,
    name: 'password_reset_expiry_ttl',
  },
);
