import http from 'http';
import { AddressInfo } from 'net';
import { Server } from 'socket.io';
import { io as connect, Socket } from 'socket.io-client';
import app from '../src/app';
import { initializeSocket } from '../src/socket/notification.socket';
import { connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, api, TestUser } from './helpers';

let server: http.Server;
let io: Server;
let url: string;
const clients: Socket[] = [];

beforeAll(async () => {
  await connectTestDb();
  server = http.createServer(app);
  io = new Server(server);
  initializeSocket(io);
  app.set('io', io);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
  clients.splice(0).forEach((c) => c.disconnect());
});

afterAll(async () => {
  io.close();
  await new Promise((r) => server.close(r));
  await disconnectTestDb();
});

const client = (token?: string) =>
  new Promise<Socket>((resolve, reject) => {
    const s = connect(url, { auth: token ? { token } : {}, transports: ['websocket'], forceNew: true });
    clients.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });

const join = (s: Socket, ref: string) =>
  new Promise<{ ok: boolean; error?: string }>((resolve) => s.emit('repository:join', ref, resolve));

const nextEvent = <T>(s: Socket, event: string, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    s.once(event, (data: T) => {
      clearTimeout(t);
      resolve(data);
    });
  });

describe('Socket.IO', () => {
  let owner: TestUser;
  let stranger: TestUser;

  beforeEach(async () => {
    await clearTestDb();
    owner = await createUser({ username: 'owner' });
    stranger = await createUser({ username: 'stranger' });
  });

  it('rejects an invalid token', async () => {
    await expect(client('garbage')).rejects.toThrow('Invalid token');
  });

  it('only lets authorised sockets join private repository rooms (was: anyone could join)', async () => {
    const priv = await createRepo(owner, { name: 'secret', isPrivate: true });
    const anon = await client();
    expect(await join(anon, priv.id)).toEqual({ ok: false, error: 'Repository not found' });
    const other = await client(stranger.token);
    expect((await join(other, 'owner/secret')).ok).toBe(false);
    const own = await client(owner.token);
    expect((await join(own, priv.id)).ok).toBe(true);
  });

  it('delivers repository events to the room and notifications to the user', async () => {
    const pub = await createRepo(owner, { name: 'open' });
    const watcher = await client();
    expect((await join(watcher, 'owner/open')).ok).toBe(true);
    const ownerSocket = await client(owner.token);
    await nextEvent(ownerSocket, 'notification:unread_count');

    const created = nextEvent<{ number: number; repositoryId: string }>(watcher, 'issue:created');
    const notified = nextEvent<{ type: string }>(ownerSocket, 'notification:new');
    await api().post(`${pub.path}/issues`).set(stranger.auth).send({ title: 'Live!' });

    expect(await created).toMatchObject({ number: 1, repositoryId: pub.id });
    expect((await notified).type).toBe('issue');
  });

  it('sends star notifications in real time (was: stored only)', async () => {
    const pub = await createRepo(owner, { name: 'starme' });
    const ownerSocket = await client(owner.token);
    await nextEvent(ownerSocket, 'notification:unread_count');
    const notified = nextEvent<{ type: string }>(ownerSocket, 'notification:new');
    await api().post(`${pub.path}/star`).set(stranger.auth);
    expect((await notified).type).toBe('star');
  });
});
