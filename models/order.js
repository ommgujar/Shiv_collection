const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const orderSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },

        // copied from the product at purchase time, so old orders never change
        items: [
            {
                product: { type: Schema.Types.ObjectId, ref: "Product" },
                title: String,
                image: String,
                size: String,
                color: String,
                quantity: Number,
                price: Number,
            },
        ],

        fullName: String,
        phone: String,
        address: String,
        city: String,
        state: String,
        pincode: String,

        paymentMethod: { type: String, enum: ["COD", "ONLINE"], required: true },
        paymentStatus: {
            type: String,
            enum: ["Pending", "Paid", "Failed"],
            default: "Pending",
        },
        razorpayOrderId: String,
        razorpayPaymentId: String,

        totalAmount: { type: Number, required: true },
        status: {
            type: String,
            enum: ["Awaiting Payment", "Placed", "Packed", "Shipped", "Delivered", "Cancelled"],
            default: "Placed",
        },

        // true while the pieces are taken out of the product stock
        stockReserved: { type: Boolean, default: false },
    },
    { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);

// ================= INDEXES for fast queries =================
const Order = module.exports;
Order.collection.createIndex({ user: 1, createdAt: -1 }).catch(() => {});
Order.collection.createIndex({ status: 1, createdAt: -1 }).catch(() => {});