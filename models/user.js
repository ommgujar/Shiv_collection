const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const passportLocalMongooseImport = require("passport-local-mongoose");
const passportLocalMongoose =
    passportLocalMongooseImport.default || passportLocalMongooseImport;

const userSchema = new Schema({
    email: { type: String, required: true },

    // "customer" can browse and buy, "shopkeeper" can also add/edit/delete products
    role: { type: String, enum: ["customer", "shopkeeper"], default: "customer" },

    // saved items
    wishlist: [{ type: Schema.Types.ObjectId, ref: "Product" }],

    // shopping cart
    cart: [
        {
            product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
            size: String,
            color: String,
            quantity: { type: Number, default: 1, min: 1 },
        },
    ],
});

// adds username, hashed password and login helpers
userSchema.plugin(passportLocalMongoose);

module.exports = mongoose.model("User", userSchema);