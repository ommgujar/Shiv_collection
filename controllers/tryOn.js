const Product = require("../models/product");

const ALLOWED_GARMENT_TYPES = ["auto", "tops", "bottoms", "one-pieces"];
const MAX_TRYONS_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

// In-memory daily usage tracker per user
const usageMap = new Map();

function checkRateLimit(userId) {
    const key = String(userId);
    const now = Date.now();
    const record = usageMap.get(key);

    if (!record || now > record.resetAt) {
        return { allowed: true, count: 0, resetAt: now + DAY_MS };
    }
    if (record.count >= MAX_TRYONS_PER_DAY) {
        return { allowed: false, count: record.count, resetAt: record.resetAt };
    }
    return { allowed: true, count: record.count, resetAt: record.resetAt };
}

function recordUsage(userId, resetAt) {
    const key = String(userId);
    const prev = usageMap.get(key);
    const count = prev && Date.now() <= prev.resetAt ? prev.count + 1 : 1;
    usageMap.set(key, { count, resetAt });
    return Math.max(0, MAX_TRYONS_PER_DAY - count);
}

async function fetchGarmentBlob(url) {
    const optimized = url.includes("/upload/")
        ? url.replace("/upload/", "/upload/f_jpg,q_auto,w_800,c_limit/")
        : url;

    const res = await fetch(optimized, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) {
        throw new Error(`Could not download product image (HTTP ${res.status}).`);
    }
    const contentType = (res.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
    return new Blob([await res.arrayBuffer()], { type: contentType });
}

async function tryOnWithIdmVton({ personBlob, garmentBlob, productTitle }) {
    const { Client, handle_file } = await import("@gradio/client");
    const opts = process.env.HF_TOKEN ? { hf_token: process.env.HF_TOKEN } : undefined;
    const client = await Client.connect("yisol/IDM-VTON", opts);

    const result = await client.predict("/tryon", {
        dict: { background: handle_file(personBlob), layers: [], composite: null },
        garm_img: handle_file(garmentBlob),
        garment_des: productTitle || "Clothing item",
        is_checked: true,
        is_checked_crop: false,
        denoise_steps: 30,
        seed: 42,
    });

    const out = result?.data?.[0];
    const url = out && (out.url || out.path);
    if (!url) {
        throw new Error("IDM-VTON did not return an image.");
    }
    return url;
}

async function tryOnWithLeffa({ personBlob, garmentBlob, garmentType }) {
    const { Client, handle_file } = await import("@gradio/client");
    const opts = process.env.HF_TOKEN ? { hf_token: process.env.HF_TOKEN } : undefined;
    const client = await Client.connect("franciszzj/Leffa", opts);

    const leffaType = {
        auto: "upper_body",
        tops: "upper_body",
        bottoms: "lower_body",
        "one-pieces": "dresses",
    }[garmentType] || "upper_body";

    const result = await client.predict("/leffa_predict_vt", {
        src_image_path: handle_file(personBlob),
        ref_image_path: handle_file(garmentBlob),
        ref_acceleration: false,
        step: 30,
        scale: 2.5,
        seed: 42,
        vt_model_type: "viton_hd",
        vt_garment_type: leffaType,
        vt_repaint: false,
    });

    const out = result?.data?.[0];
    const url = out && (out.url || out.path);
    if (!url) {
        throw new Error("Leffa did not return an image.");
    }
    return url;
}

module.exports.generateTryOn = async (req, res) => {
    const limit = checkRateLimit(req.user._id);
    if (!limit.allowed) {
        return res.status(429).json({
            error: `Daily limit reached (${MAX_TRYONS_PER_DAY} try-ons per day). Please try again tomorrow.`,
        });
    }

    if (!req.file) {
        return res.status(400).json({
            error: "Please upload a clear photo (JPG, PNG, or WebP, max 5 MB).",
        });
    }

    const product = await Product.findById(req.params.id)
        .select("title category image")
        .lean();

    if (!product || !product.image || !product.image.url) {
        return res.status(404).json({ error: "Product image not found." });
    }

    const garmentType = ALLOWED_GARMENT_TYPES.includes(req.body.garmentType)
        ? req.body.garmentType
        : "auto";

    const personBlob = new Blob([req.file.buffer], { type: req.file.mimetype });

    let garmentBlob;
    try {
        garmentBlob = await fetchGarmentBlob(product.image.url);
    } catch (err) {
        return res.status(502).json({ error: err.message || "Could not load product image." });
    }

    // Use Leffa first for bottoms/dresses, IDM-VTON first for tops/auto, with automatic fallback
    const providers = garmentType === "bottoms" || garmentType === "one-pieces"
        ? [
            () => tryOnWithLeffa({ personBlob, garmentBlob, garmentType }),
            () => tryOnWithIdmVton({ personBlob, garmentBlob, productTitle: product.title }),
          ]
        : [
            () => tryOnWithIdmVton({ personBlob, garmentBlob, productTitle: product.title }),
            () => tryOnWithLeffa({ personBlob, garmentBlob, garmentType }),
          ];

    let lastErr;
    for (const run of providers) {
        try {
            const imageUrl = await run();
            const remaining = recordUsage(req.user._id, limit.resetAt);
            return res.json({ imageUrl, remaining });
        } catch (err) {
            lastErr = err;
            console.error("Free Virtual Try-On provider error:", err && err.message ? err.message : err);
        }
    }

    return res.status(502).json({
        error: "Free Virtual Try-On servers are busy right now. Please try again in a moment.",
    });
};
