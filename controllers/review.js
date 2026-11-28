const Product = require("../models/product");
const Review = require("../models/review");
const { invalidateProducts } = require("../utils/cache");

// ---------- ADD REVIEW (logged-in customers) ----------
module.exports.createReview = async (req, res) => {
    const product = await Product.findById(req.params.id);

    if (!product) {
        req.flash("error", "This product does not exist.");
        return res.redirect("/products");
    }

    const newReview = new Review(req.body.review);
    newReview.author = req.user._id;

    product.reviews.push(newReview);

    await Promise.all([newReview.save(), product.save()]);
    invalidateProducts(product._id);

    req.flash("success", "Thanks! Your review has been posted.");
    res.redirect(`/products/${product._id}`);
};

// ---------- DELETE REVIEW (only the person who wrote it) ----------
module.exports.destroyReview = async (req, res) => {
    const { id, reviewId } = req.params;

    await Promise.all([
        Product.findByIdAndUpdate(id, { $pull: { reviews: reviewId } }),
        Review.findByIdAndDelete(reviewId),
    ]);
    invalidateProducts(id);

    req.flash("success", "Review deleted.");
    res.redirect(`/products/${id}`);
};