// Runs before any test module is loaded. Values set here win over server/.env
// because dotenv never overrides variables that already exist.
//
// Tests use a separate database on the local MongoDB. The helpers refuse to
// touch any database whose name does not end in "_test".
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/gitforge_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef0123456789';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-0123456789abcdef012345678';
process.env.JWT_EMAIL_SECRET = 'test-email-secret-0123456789abcdef0123456789a';
process.env.JWT_RESET_SECRET = 'test-reset-secret-0123456789abcdef0123456789a';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.BCRYPT_SALT_ROUNDS = '4';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.UPLOAD_DIR = 'uploads-test';
