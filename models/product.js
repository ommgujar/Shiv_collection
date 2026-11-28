const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const Review = require("./review.js");
const { CATEGORIES } = require("../schema.js");

const productSchema = new Schema(
    {
        title: { type: String, required: true },
        description: { type: String, required: true },
        category: { type: String, enum: CATEGORIES, required: true },
        brand: String,
        price: { type: Number, required: true, min: 0 },
        discountPrice: { type: Number, min: 0 },
        sizes: [String],
        colors: [String],
        stock: { type: Number, default: 0, min: 0 },
        image: {
            url: String,
            filename: String,
        },
        reviews: [{ type: Schema.Types.ObjectId, ref: "Review" }],
        addedBy: { type: Schema.Types.ObjectId, ref: "User" },
    },
    { timestamps: true }
);

// when a product is deleted, delete its reviews too
productSchema.post("findOneAndDelete", async (product) => {
    if (product) {
        await Review.deleteMany({ _id: { $in: product.reviews } });
    }
});

module.exports = mongoose.model("Product", productSchema);

// ================= INDEXES for fast queries =================
// Product listing page filters by category and sorts by price/createdAt
const Product = module.exports;
Product.collection.createIndex({ category: 1, createdAt: -1 }).catch(() => {});
Product.collection.createIndex({ category: 1, price: 1 }).catch(() => {});
Product.collection.createIndex({ title: "text", brand: "text", description: "text" }).catch(() => {});