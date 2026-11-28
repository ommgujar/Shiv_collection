// Lightweight bounded in-memory TTL cache to avoid repeated MongoDB Atlas round-trips.
class MemoryCache {
    constructor(maxSize = 500) {
        this.maxSize = maxSize;
        this.map = new Map();
    }

    get(key) {
        const entry = this.map.get(key);
        if (!entry) return undefined;
        if (entry.expiresAt && Date.now() > entry.expiresAt) {
            this.map.delete(key);
            return undefined;
        }
        return entry.value;
    }

    set(key, value, ttlMs = 60_000) {
        if (this.map.size >= this.maxSize && !this.map.has(key)) {
            const oldestKey = this.map.keys().next().value;
            this.map.delete(oldestKey);
        }
        this.map.set(key, {
            value,
            expiresAt: ttlMs ? Date.now() + ttlMs : 0,
        });
    }

    del(key) {
        this.map.delete(key);
    }

    clear() {
        this.map.clear();
    }
}

const sessionCache = new MemoryCache(1000);
const userCache = new MemoryCache(500);
const productListCache = new MemoryCache(200);
const productDetailCache = new MemoryCache(300);

module.exports = {
    MemoryCache,
    sessionCache,
    userCache,
    productListCache,
    productDetailCache,
    invalidateUser: (userId) => {
        const idStr = String(userId);
        userCache.del(idStr);
        for (const [k, entry] of userCache.map.entries()) {
            if (entry.value && String(entry.value._id) === idStr) {
                userCache.del(k);
            }
        }
    },
    invalidateProducts: (productId) => {
        productListCache.clear();
        if (productId) {
            productDetailCache.del(String(productId));
        } else {
            productDetailCache.clear();
        }
    },
};
