import bcrypt from "bcryptjs";
import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: true,
    select: false,
    validate: [
      {
        validator: (value) => typeof value === "string" && Array.from(value).length >= 8,
        message: "Password must be at least 8 characters long",
      },
      {
        // bcrypt processes at most 72 UTF-8 bytes; reject longer inputs rather than
        // silently treating passwords with the same 72-byte prefix as equivalent.
        validator: (value) => typeof value === "string" && Buffer.byteLength(value, "utf8") <= 72,
        message: "Password must not exceed 72 UTF-8 bytes",
      },
    ],
  },
  role: {
    type: String,
    enum: ["user", "admin"],
    default: "user",
  },
}, { timestamps: true });

// This model never persists a raw password. Authentication endpoints are not part
// of this phase; a future auth service can still rely on the model-level safeguard.
userSchema.pre("save", async function hashPasswordBeforeSave() {
  if (this.isModified("password")) {
    this.password = await bcrypt.hash(this.password, 12);
  }
});

userSchema.methods.comparePassword = function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
