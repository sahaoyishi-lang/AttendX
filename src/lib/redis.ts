import { Redis } from "@upstash/redis";

let redisClient: Redis | null = null;

/**
 * Returns a singleton Upstash Redis client for ephemeral verification and WebAuthn challenges.
 */
export function getRedis(): Redis {
  if (redisClient) {
    return redisClient;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    throw new Error(
      "Missing UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN environment variables."
    );
  }

  redisClient = new Redis({ url, token });
  return redisClient;
}
