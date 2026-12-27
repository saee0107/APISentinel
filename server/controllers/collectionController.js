import mongoose from "mongoose";
import Collection from "../models/Collection.js";
import SavedRequest from "../models/SavedRequest.js";
import { publicSavedRequest } from "../utils/savedRequestConfig.js";
import { asyncHandler } from "../utils/asyncHandler.js";

function validCollectionFields(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Request body must be a JSON object";
  if (!partial || Object.hasOwn(body, "name")) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 120) return "Collection name is required and must be at most 120 characters";
  }
  if (Object.hasOwn(body, "description") && (typeof body.description !== "string" || body.description.length > 1000)) {
    return "Collection description must be a string of at most 1000 characters";
  }
  if (Object.keys(body).some((key) => !["name", "description"].includes(key))) return "Only name and description may be set";
  return null;
}

function pageOptions(query) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  return Number.isInteger(page) && page > 0 && Number.isInteger(limit) && limit > 0 && limit <= 100 ? { page, limit } : null;
}

function collectionSummary(collection, requestCount = 0) {
  return {
    id: String(collection._id),
    name: collection.name,
    description: collection.description,
    requestCount,
    createdAt: collection.createdAt,
    updatedAt: collection.updatedAt,
  };
}

async function findOwnedCollection(id, owner) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Collection.findOne({ _id: id, owner });
}

export const createCollection = asyncHandler(async (request, response) => {
  const validationError = validCollectionFields(request.body);
  if (validationError) return response.status(400).json({ success: false, message: validationError });
  const collection = await Collection.create({
    name: request.body.name.trim(),
    description: request.body.description?.trim() || "",
    owner: request.user.id,
  });
  return response.status(201).json({ success: true, data: collectionSummary(collection) });
});

export const listCollections = asyncHandler(async (request, response) => {
  const paging = pageOptions(request.query);
  if (!paging) return response.status(400).json({ success: false, message: "Page must be positive and limit must be between 1 and 100" });
  const filter = { owner: request.user.id };
  const [collections, total] = await Promise.all([
    Collection.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((paging.page - 1) * paging.limit).limit(paging.limit).lean(),
    Collection.countDocuments(filter),
  ]);
  const ids = collections.map(({ _id }) => _id);
  const counts = ids.length ? await SavedRequest.aggregate([
    { $match: { owner: new mongoose.Types.ObjectId(request.user.id), collection: { $in: ids } } },
    { $group: { _id: "$collection", count: { $sum: 1 } } },
  ]) : [];
  const countByCollection = new Map(counts.map(({ _id, count }) => [String(_id), count]));
  return response.json({
    success: true,
    data: collections.map((collection) => collectionSummary(collection, countByCollection.get(String(collection._id)) || 0)),
    pagination: { ...paging, total, pages: Math.ceil(total / paging.limit) },
  });
});

export const getCollection = asyncHandler(async (request, response) => {
  const collection = await findOwnedCollection(request.params.id, request.user.id);
  if (!collection) return response.status(404).json({ success: false, message: "Collection not found" });
  const requests = await SavedRequest.find({ owner: request.user.id, collection: collection._id }).sort({ createdAt: -1 }).lean();
  return response.json({
    success: true,
    data: { ...collectionSummary(collection, requests.length), requests: requests.map(publicSavedRequest) },
  });
});

export const updateCollection = asyncHandler(async (request, response) => {
  const validationError = validCollectionFields(request.body, { partial: true });
  if (validationError) return response.status(400).json({ success: false, message: validationError });
  if (Object.keys(request.body).length === 0) return response.status(400).json({ success: false, message: "At least one collection field must be provided" });
  const update = {};
  if (Object.hasOwn(request.body, "name")) update.name = request.body.name.trim();
  if (Object.hasOwn(request.body, "description")) update.description = request.body.description.trim();
  const collection = await Collection.findOneAndUpdate(
    { _id: mongoose.isValidObjectId(request.params.id) ? request.params.id : null, owner: request.user.id },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  );
  if (!collection) return response.status(404).json({ success: false, message: "Collection not found" });
  const requestCount = await SavedRequest.countDocuments({ owner: request.user.id, collection: collection._id });
  return response.json({ success: true, data: collectionSummary(collection, requestCount) });
});

export const deleteCollection = asyncHandler(async (request, response) => {
  const collection = await findOwnedCollection(request.params.id, request.user.id);
  if (!collection) return response.status(404).json({ success: false, message: "Collection not found" });

  // Keep saved requests and make them uncategorized before removing the collection.
  const linkedRequests = await SavedRequest.find({ collection: collection._id }).select("_id").lean();
  await SavedRequest.updateMany({ collection: collection._id }, { $set: { collection: null } });
  try {
    await Collection.deleteOne({ _id: collection._id, owner: request.user.id });
  } catch (error) {
    await SavedRequest.updateMany({ _id: { $in: linkedRequests.map(({ _id }) => _id) } }, { $set: { collection: collection._id } });
    await Collection.updateOne({ _id: collection._id, owner: request.user.id }, { $addToSet: { requests: { $each: linkedRequests.map(({ _id }) => _id) } } });
    throw error;
  }
  return response.json({ success: true, message: "Collection deleted; its saved requests are now uncategorized" });
});
