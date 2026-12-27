import mongoose from "mongoose";

const collectionSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 120,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: "",
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  requests: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "SavedRequest",
  }],
}, { timestamps: true, suppressReservedKeysWarning: true });

collectionSchema.index({ owner: 1, updatedAt: -1 });
collectionSchema.index({ owner: 1, name: 1 });

const Collection = mongoose.models.Collection || mongoose.model("Collection", collectionSchema);

export default Collection;
