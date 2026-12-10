import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { verifyTableToken } from '../utils/crypto.ts';

let ioInstance: SocketIOServer | null = null;

export function initRealtime(httpServer: HttpServer): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: true,
      credentials: true,
    },
  });

  ioInstance.on('connection', (socket) => {
    socket.on('join:dashboard', (payload: { restaurantId: number; channel: 'kitchen' | 'staff' | 'admin' }) => {
      if (!payload || !Number.isInteger(payload.restaurantId)) return;
      const room = `restaurant:${payload.restaurantId}:${payload.channel}`;
      socket.join(room);
    });

    socket.on('join:table', (payload: { tableToken: string; orderCode?: string }) => {
      if (!payload?.tableToken) return;
      const verified = verifyTableToken(payload.tableToken);
      if (!verified) return;
      socket.join(`table:${verified.tableId}`);
      if (payload.orderCode) {
        socket.join(`order:${payload.orderCode}`);
      }
    });
  });

  return ioInstance;
}

export function emitRestaurantEvent(
  restaurantId: number,
  channels: Array<'kitchen' | 'staff' | 'admin'>,
  event: string,
  payload: unknown,
): void {
  if (!ioInstance) return;
  for (const ch of channels) {
    ioInstance.to(`restaurant:${restaurantId}:${ch}`).emit(event, payload);
  }
}

export function emitTableEvent(
  tableId: number,
  event: string,
  payload: unknown,
  orderCode?: string,
): void {
  if (!ioInstance) return;
  ioInstance.to(`table:${tableId}`).emit(event, payload);
  if (orderCode) {
    ioInstance.to(`order:${orderCode}`).emit(event, payload);
  }
}
