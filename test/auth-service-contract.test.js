import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const authServicePath = path.join(directory, "../src/modules/auth/service/auth.service.js");

const ROLES = {
  CUSTOMER: "CUSTOMER",
};

function toPlainData(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadAuthService({ bcrypt = {}, repo = {} } = {}) {
  return loadModuleWithMocks(authServicePath, {
    bcryptjs: {
      default: {
        compare: async () => true,
        hash: async (value) => `hashed:${value}`,
        ...bcrypt,
      },
    },
    "node:crypto": {
      default: {
        createHash: () => ({
          update: (value) => ({
            digest: () => `hash:${value}`,
          }),
        }),
        randomInt: () => 123456,
        randomUUID: () => "session-id",
      },
    },
    "@/modules/auth/repository/auth.repository.js": repo,
    "@/shared/cache/memory-cache.js": {
      remember: async (_key, compute) => compute(),
      invalidate: () => undefined,
    },
    "google-auth-library": {
      OAuth2Client: class OAuth2Client {
        async verifyIdToken() {
          return { getPayload: () => null };
        }
      },
    },
    "@/config/jwt.js": {
      signAccessToken: ({ sub }) => `access:${sub}`,
      signRefreshToken: ({ sub }) => `refresh:${sub}`,
      verifyRefreshToken: () => ({ exp: 2_000_000_000 }),
    },
    "@/config/env.js": {
      default: {
        BCRYPT_SALT_ROUNDS: 10,
        GOOGLE_CLIENT_ID: "client-id",
      },
    },
    "@/shared/services/mail.service.js": {
      sendPasswordResetCode: async () => undefined,
    },
    "@/shared/services/sms.service.js": {
      sendOtpSms: async () => true,
    },
    "@/shared/redis/redis-store.js": {
      executeRedis: async () => ({ ok: false, value: null }),
    },
    "@/shared/constants/roles.js": {
      ADMIN_PORTAL_ROLE_VALUES: [],
      ROLES,
      STAFF_PORTAL_ROLE_VALUES: [],
    },
  });
}

test("login issues a scoped session and returns deduplicated permissions", async () => {
  const sessions = [];
  const user = {
    id: 7,
    fullName: "Customer One",
    email: "customer@example.com",
    password: "stored-password",
    status: "ACTIVE",
    role: {
      name: ROLES.CUSTOMER,
      permissions: [{ permission: { key: "order.read" } }],
    },
    permissions: [
      { permission: { key: "profile.write" } },
      { permission: { key: "order.read" } },
    ],
  };
  const service = await loadAuthService({
    repo: {
      createRefreshToken: async (payload) => sessions.push(payload),
      findUserByEmail: async () => user,
    },
  });

  const result = await service.login(
    { email: user.email, password: "correct-password" },
    { userAgent: "contract-test", ipAddress: "127.0.0.1" },
  );

  assert.deepEqual(toPlainData(result), {
    accessToken: "access:7",
    refreshToken: "refresh:7",
    user: {
      id: 7,
      fullName: "Customer One",
      email: "customer@example.com",
      phone: null,
      role: ROLES.CUSTOMER,
      permissions: ["order.read", "profile.write"],
    },
  });
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].userId, 7);
  assert.equal(sessions[0].tokenHash, "hash:refresh:7");
  assert.equal(sessions[0].userAgent, "contract-test");
  assert.equal(sessions[0].ipAddress, "127.0.0.1");
  assert.ok(Number.isFinite(Date.parse(String(sessions[0].expiresAt))));
});

test("resetPassword consumes one code, updates the password, and revokes sessions", async () => {
  const calls = [];
  const service = await loadAuthService({
    bcrypt: {
      compare: async (value, hash) => value === "123456" && hash === "reset-hash",
    },
    repo: {
      consumePasswordResetCode: async (id, usedAt) => {
        calls.push({ type: "consume", id, usedAt });
        return { count: 1 };
      },
      findLatestValidPasswordResetCode: async () => ({ id: 31, codeHash: "reset-hash" }),
      findUserByEmail: async () => ({
        id: 7,
        password: "stored-password",
        deletedAt: null,
      }),
      revokeAllRefreshTokens: async (userId) => calls.push({ type: "revoke", userId }),
      runTransaction: async (callback) => callback({}),
      updateUser: async (userId, payload) => calls.push({ type: "update", userId, payload }),
    },
  });

  const result = await service.resetPassword({
    email: "customer@example.com",
    code: "123456",
    newPassword: "new-password",
  });

  assert.equal(result, true);
  assert.equal(calls[0].type, "consume");
  assert.deepEqual(toPlainData(calls.slice(1)), [
    { type: "update", userId: 7, payload: { password: "hashed:new-password" } },
    { type: "revoke", userId: 7 },
  ]);
});
