
// Environment configuration helper to separate Live vs Dev secrets
// based on REPLIT_DEPLOYMENT environment variable

const isLive = process.env.REPLIT_DEPLOYMENT === '1';

// Helper to get variable based on environment
const getEnv = (liveKey: string, devKey: string, fallback?: string): string => {
    const key = isLive ? liveKey : devKey;
    return process.env[key] || process.env[liveKey] || process.env[devKey] || fallback || '';
};

export const EnvConfig = {
    isLive,
    stripe: {
        secretKey: getEnv('LIVE_STRIPE_SECRET_KEY', 'DEV_STRIPE_SECRET_KEY', process.env.STRIPE_SECRET_KEY),
        publicKey: getEnv('LIVE_VITE_STRIPE_PUBLIC_KEY', 'DEV_VITE_STRIPE_PUBLIC_KEY', process.env.VITE_STRIPE_PUBLIC_KEY),
        prices: {
            owned: getEnv('LIVE_STRIPE_PRICE_OWNED', 'DEV_STRIPE_PRICE_OWNED', process.env.STRIPE_PRICE_OWNED || "price_owned_account"),
            rented: getEnv('LIVE_STRIPE_PRICE_RENTED', 'DEV_STRIPE_PRICE_RENTED', process.env.STRIPE_PRICE_RENTED || "price_rented_account"),
            onetime: getEnv('LIVE_STRIPE_PRICE_ONETIME', 'DEV_STRIPE_PRICE_ONETIME', process.env.STRIPE_PRICE_ONETIME || "price_onetime_account"),
        },
        webhookSecret: getEnv('LIVE_STRIPE_WEBHOOK_SECRET', 'DEV_STRIPE_WEBHOOK_SECRET', process.env.STRIPE_WEBHOOK_SECRET)
    },
    paypal: {
        clientId: getEnv('LIVE_PAYPAL_CLIENT_ID', 'DEV_PAYPAL_CLIENT_ID', process.env.PAYPAL_CLIENT_ID),
        clientSecret: getEnv('LIVE_PAYPAL_CLIENT_SECRET', 'DEV_PAYPAL_CLIENT_SECRET', process.env.PAYPAL_CLIENT_SECRET)
    },
    get adminSecretKey(): string {
        const key = getEnv('LIVE_ADMIN_SECRET_KEY', 'DEV_ADMIN_SECRET_KEY', process.env.ADMIN_SECRET_KEY);
        if (isLive && (!key || key.length < 16)) {
            throw new Error('LIVE_ADMIN_SECRET_KEY or ADMIN_SECRET_KEY must be set in production (min 16 characters).');
        }
        return key || (isLive ? '' : 'warm-like-super-admin-2024');
    }
};
