const {
    productSchema,
    reviewSchema,
    cartItemSchema,
    checkoutSchema,
} = require("./schema.js");
const ExpressError = require("./utils/ExpressError");
const Review = require("./models/review");

module.exports.isLoggedIn = (req, res, next) => {
    if (!req.isAuthenticated()) {
        if (req.headers.accept && req.headers.accept.includes("application/json")) {
            return res.status(401).json({ error: "Please login first!" });
        }
        req.session.redirectUrl = req.originalUrl;
        req.flash("error", "Please login first!");
        return res.redirect("/login");
    }
    next();
};

module.exports.saveRedirectUrl = (req, res, next) => {
    if (req.session.redirectUrl) {
        res.locals.redirectUrl = req.session.redirectUrl;
    }
    next();
};

// Only the shopkeeper can add / edit / delete products.
module.exports.isShopkeeper = (req, res, next) => {
    if (!req.isAuthenticated() || req.user.role !== "shopkeeper") {
        req.flash("error", "Only the shopkeeper can do this.");
        return res.redirect("/products");
    }
    next();
};

// ---------- helper ----------
const validateWith = (schema) => (req, res, next) => {
    let { error, value } = schema.validate(req.body);
    if (error) {
        let errMsg = error.details.map((el) => el.message).join(",");
        throw new ExpressError(400, errMsg);
    }
    req.body = value; // use the converted values (numbers, arrays)
    next();
};

module.exports.validateProduct = validateWith(productSchema);
module.exports.validateReview = validateWith(reviewSchema);
module.exports.validateCartItem = validateWith(cartItemSchema);
module.exports.validateCheckout = validateWith(checkoutSchema);

// Only customers (not shopkeepers) can use cart & wishlist.
module.exports.isCustomer = (req, res, next) => {
    if (req.user && req.user.role === "shopkeeper") {
        req.flash("error", "Cart and wishlist are not available for shopkeepers.");
        return res.redirect("/products");
    }
    next();
};

module.exports.isReviewAuthor = async (req, res, next) => {
    let { id, reviewId } = req.params;
    let review = await Review.findById(reviewId);
    if (!review || !review.author.equals(res.locals.currUser._id)) {
        req.flash("error", "You have no access to delete this review");
        return res.redirect(`/products/${id}`);
    }
    next();
};