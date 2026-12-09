import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { User } from '../src/models/User.model';
import { Repository } from '../src/models/Repository.model';
import { AuthService } from '../src/services/auth.service';

export const api = () => request(app);

export async function connectTestDb(): Promise<void> {
  const uri = process.env.MONGODB_URI!;
  const dbName = new URL(uri).pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run tests against non-test database "${dbName}"`);
  }
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  }
  // Build indexes so unique constraints behave like production.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  // Start every test file from an empty database, whatever ran before it.
  await clearTestDb();
}

export async function clearTestDb(): Promise<void> {
  const db = mongoose.connection.db!;
  if (!db.databaseName.endsWith('_test')) throw new Error('Refusing to clear a non-test database');
  const collections = await db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

export async function disconnectTestDb(): Promise<void> {
  await mongoose.connection.close();
}

export interface TestUser {
  id: string;
  username: string;
  token: string;
  auth: { Authorization: string };
}

let counter = 0;

export async function createUser(overrides: Partial<{ username: string; role: 'user' | 'admin' }> = {}): Promise<TestUser> {
  counter += 1;
  const username = overrides.username ?? `user${counter}${Date.now().toString(36)}`;
  const user = await User.create({
    username,
    email: `${username}@example.test`,
    password: 'Password123',
    displayName: username,
    role: overrides.role ?? 'user',
  });
  const token = AuthService.generateAccessToken(user._id.toString(), user.role);
  return { id: user._id.toString(), username: user.username, token, auth: { Authorization: `Bearer ${token}` } };
}

export async function createRepo(
  owner: TestUser,
  data: Partial<{ name: string; isPrivate: boolean; initWithReadme: boolean }> = {}
): Promise<{ id: string; fullName: string; path: string }> {
  const name = data.name ?? `repo${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const res = await api()
    .post('/api/repositories')
    .set(owner.auth)
    .send({ name, isPrivate: data.isPrivate ?? false, initWithReadme: data.initWithReadme ?? true });
  if (res.status !== 201) throw new Error(`createRepo failed: ${res.status} ${JSON.stringify(res.body)}`);
  const repo = await Repository.findById(res.body.data.repository._id);
  return { id: repo!._id.toString(), fullName: repo!.fullName, path: `/api/repositories/${repo!.fullName}` };
}

export async function addCollaborator(repoId: string, user: TestUser, permission: 'read' | 'triage' | 'write' | 'admin') {
  await Repository.findByIdAndUpdate(repoId, { $push: { collaborators: { user: user.id, permission } } });
}
