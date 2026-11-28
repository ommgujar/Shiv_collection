const Joi = require("joi");

const CATEGORIES = ["Men", "Women", "Kids", "Accessories", "Footwear"];
const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "Free Size"];

module.exports.CATEGORIES = CATEGORIES;
module.exports.SIZES = SIZES;

// ---------- PRODUCT ----------
module.exports.productSchema = Joi.object({
    product: Joi.object({
        title: Joi.string().required(),
        description: Joi.string().required(),
        category: Joi.string().valid(...CATEGORIES).required(),
        brand: Joi.string().allow("", null),
        price: Joi.number().required().min(0),
        discountPrice: Joi.number().min(0).allow("", null),
        // one ticked checkbox arrives as a string, many as an array
        sizes: Joi.array().items(Joi.string().valid(...SIZES)).single().min(1).required(),
        colors: Joi.string().allow("", null), // comma separated e.g. "Red, Blue"
        stock: Joi.number().integer().min(0).required(),
        image: Joi.object({
            filename: Joi.string().allow("", null),
            url: Joi.string().allow("", null),
        }).allow(null),
    }).required(),
});

// ---------- REVIEW ----------
module.exports.reviewSchema = Joi.object({
    review: Joi.object({
        rating: Joi.number().required().min(1).max(5),
        comment: Joi.string().required(),
    }).required(),
});

// ---------- ADD TO CART ----------
module.exports.cartItemSchema = Joi.object({
    size: Joi.string().valid(...SIZES).required(),
    color: Joi.string().allow("", null),
    quantity: Joi.number().integer().min(1).max(10).default(1),
});

// ---------- CHECKOUT ----------
module.exports.checkoutSchema = Joi.object({
    order: Joi.object({
        fullName: Joi.string().required(),
        phone: Joi.string().pattern(/^[0-9]{10}$/).required(),
        address: Joi.string().required(),
        city: Joi.string().required(),
        state: Joi.string().required(),
        pincode: Joi.string().pattern(/^[0-9]{6}$/).required(),
       paymentMethod: Joi.string().valid("COD", "ONLINE").required(),
    }).required(),
});